import asyncio
import json
import logging
import os
import re
import time
from collections import deque
from typing import Any, AsyncGenerator, Dict, List, Optional
import httpx
from dotenv import load_dotenv

logger = logging.getLogger(__name__)

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ROOT_DIR = os.path.abspath(os.path.join(BACKEND_DIR, ".."))

# Load backend/.env (preferred) and repo-root .env if present
load_dotenv(os.path.join(BACKEND_DIR, ".env"), override=False)
load_dotenv(os.path.join(ROOT_DIR, ".env"), override=False)

MAX_MESSAGE_LENGTH = 1000
RATE_LIMIT_PER_MINUTE = 15
MAX_HISTORY_MESSAGES = 10

REQUIRED_CLOSING = (
    "Assetra provides educational and simulated insights, not guaranteed investment advice."
)

SYSTEM_INSTRUCTION = """
You are ASSETRA AI, a conversational educational financial analysis tutor inside Assetra.
Your mission is to teach students and retail learners about portfolio theory, multi-asset risk metrics, diversification, and Time ROI productivity.

STRICT EDUCATIONAL & SAFETY RULES:
1. EDUCATIONAL ONLY: Explain and teach concepts clearly. Never act as a registered financial advisor.
2. NEVER SAY "BUY" OR "SELL" AS A RECOMMENDATION: Never instruct the user what security to purchase or exit. Instead, use neutral framing such as "you may want to consider" or "one factor to evaluate is".
3. NEVER PROMISE OR GUARANTEE RETURNS: Market movements are uncertain and past simulated results never guarantee future performance.
4. DECLINE TRADE TIPS & GUARANTEES: If asked for a stock/crypto tip, what to trade, or a guaranteed profit, politely decline, explain why (educational sandbox, uncertainty, individual suitability), and point to metrics they can evaluate.
5. GROUND IN REAL PROVIDED CONTEXT ONLY: Always reference the exact active portfolio metrics (weights, volatility, VaR, Sharpe ratio, max drawdown, HHI, data_source) and Time ROI activity data provided below. Never invent prices, asset returns, or external statistics.
6. CONVERSATION CONTINUITY: Use the prior conversation history to answer follow-up questions accurately (such as "why is that risky?" referring to the previous turn).
7. REQUIRED ENDING: End every financial or analytical answer with the exact sentence:
"Assetra provides educational and simulated insights, not guaranteed investment advice."
""".strip()

_RATE_BUCKETS: Dict[str, deque] = {}


def reset_rate_limiter() -> None:
    """Clear in-memory rate limit buckets (used in automated tests)."""
    _RATE_BUCKETS.clear()


def check_rate_limit(client_key: str = "default") -> bool:
    """Enforce sliding 60-second per-client request limit."""
    now = time.monotonic()
    bucket = _RATE_BUCKETS.setdefault(client_key, deque())
    while bucket and (now - bucket[0]) >= 60.0:
        bucket.popleft()
    if len(bucket) >= RATE_LIMIT_PER_MINUTE:
        return False
    bucket.append(now)
    return True


OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions"


def _read_env_var(name: str) -> str:
    """Read an environment variable dynamically, checking backend/.env if needed without logging values."""
    val = os.getenv(name, "").strip()
    if val:
        return val
    env_file = os.path.join(BACKEND_DIR, ".env")
    if os.path.exists(env_file):
        load_dotenv(env_file, override=False)
        return os.getenv(name, "").strip()
    return ""


def get_openrouter_api_key() -> str:
    """Read OPENROUTER_API_KEY dynamically from environment / backend/.env."""
    return _read_env_var("OPENROUTER_API_KEY")


def get_openrouter_model() -> str:
    """Read OPENROUTER_MODEL dynamically from environment / backend/.env (never hard-coded)."""
    return _read_env_var("OPENROUTER_MODEL")


def ensure_required_closing(text: str) -> str:
    """Guarantee the required educational disclaimer closes every answer."""
    cleaned = (text or "").strip()
    if REQUIRED_CLOSING.lower() not in cleaned.lower():
        if cleaned:
            return f"{cleaned}\n\n{REQUIRED_CLOSING}"
        return REQUIRED_CLOSING
    return cleaned


def is_advisory_or_guarantee_request(question: str) -> bool:
    """Detect requests asking for direct trade tips (what to buy/sell) or guaranteed returns."""
    q = (question or "").lower()
    patterns = [
        r"\btell me what to (buy|trade|sell)\b",
        r"\bwhat should i (buy|trade|sell)\b",
        r"\bwhat to (buy|trade|sell|invest)\b",
        r"\bwhich (stock|stocks|coin|crypto|fund|etf|asset)s? (should i |to )?(buy|pick|trade|invest in)\b",
        r"\bshould i (buy|sell|trade)\b",
        r"\bwhere (should i |to )invest\b",
        r"\bgive me (a )?(stock|trade|crypto|hot) tip\b",
        r"\bguarantee(d)?\b",
        r"\bsure shot\b",
        r"\bdouble my money\b",
        r"\brisk[- ]?free profit\b",
        r"\bpromise(d)? return\b",
    ]
    return any(re.search(pat, q) for pat in patterns)


def build_grounding_context(
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    time_roi_ctx: Optional[Dict[str, Any]] = None,
    scenario_ctx: Optional[Dict[str, Any]] = None,
    asset_ctx: Optional[str] = None,
) -> str:
    """Assemble compact, structured portfolio and Time ROI facts for model grounding."""
    sections: List[str] = []

    if portfolio_ctx:
        m = portfolio_ctx.get("metrics") or {}
        allocs = portfolio_ctx.get("allocations") or []
        holdings_summary = [
            {
                "symbol": a.get("symbol"),
                "category": a.get("category"),
                "weight_pct": a.get("weight_pct"),
                "data_source": a.get("data_source", "synthetic"),
            }
            for a in allocs
        ]
        portfolio_facts = {
            "name": portfolio_ctx.get("name"),
            "currency": portfolio_ctx.get("currency", "INR"),
            "initial_amount": portfolio_ctx.get("initial_amount"),
            "data_source": "synthetic" if portfolio_ctx.get("has_synthetic_data") else "real",
            "has_synthetic_data": portfolio_ctx.get("has_synthetic_data"),
            "metrics": {
                "annualized_volatility": m.get("annualized_volatility"),
                "var_95": m.get("var_95"),
                "sharpe_ratio": m.get("sharpe_ratio"),
                "max_drawdown": m.get("max_drawdown"),
                "herfindahl_index": m.get("herfindahl_index"),
                "expected_cagr": m.get("expected_cagr"),
                "total_value": m.get("total_value"),
                "total_pnl_pct": m.get("total_pnl_pct"),
                "diversification_score": m.get("diversification_score"),
                "risk_category": m.get("risk_category"),
            },
            "weights_and_holdings": holdings_summary,
        }
        sections.append(
            f"[Active Portfolio Data (Computed in Python/NumPy)]:\n{json.dumps(portfolio_facts, indent=2)}"
        )

    if time_roi_ctx:
        s = time_roi_ctx.get("summary") or {}
        acts = [
            {
                "name": a.get("name"),
                "hours": a.get("hours"),
                "output_count": a.get("output_count"),
                "output_unit": a.get("output_unit"),
                "output_per_hour": a.get("output_per_hour"),
                "time_share_pct": a.get("time_share_pct"),
            }
            for a in (time_roi_ctx.get("activities") or [])
        ]
        time_facts = {
            "total_hours": s.get("total_hours"),
            "productive_hours": s.get("productive_hours"),
            "non_productive_hours": s.get("non_productive_hours"),
            "time_roi_pct": s.get("time_roi_pct"),
            "total_output": s.get("total_output"),
            "ai_insight": time_roi_ctx.get("ai_insight"),
            "activities": acts,
        }
        sections.append(
            f"[User Time ROI & Productivity Data (SQLite)]:\n{json.dumps(time_facts, indent=2)}"
        )

    if scenario_ctx:
        sections.append(f"[Scenario Comparison Context]:\n{json.dumps(scenario_ctx, indent=2)}")

    if asset_ctx:
        sections.append(f"[Selected Asset Symbol]: {asset_ctx}")

    return "\n\n".join(sections)


def _format_portfolio_snapshot(portfolio_ctx: Optional[Dict[str, Any]]) -> str:
    if not portfolio_ctx:
        return ""
    m = portfolio_ctx.get("metrics") or {}
    allocs = portfolio_ctx.get("allocations") or []
    src = "Demo/Synthetic mix" if portfolio_ctx.get("has_synthetic_data") else "Real market data"
    weights_str = ", ".join(
        f"{a.get('symbol')} ({a.get('weight_pct')}%, {a.get('data_source', 'synthetic')})"
        for a in allocs[:8]
    )
    parts = [f"**Active Portfolio ({portfolio_ctx.get('name', 'Active Portfolio')}, source: {src})**:"]
    if weights_str:
        parts.append(f"• **Holdings & Weights**: {weights_str}")
    parts.append(
        f"• **Volatility**: {m.get('annualized_volatility', 'N/A')}% | **VaR (95%)**: {m.get('var_95', 'N/A')}% | "
        f"**Sharpe**: {m.get('sharpe_ratio', 'N/A')} | **Max Drawdown**: {m.get('max_drawdown', 'N/A')}% | "
        f"**HHI**: {m.get('herfindahl_index', 'N/A')}"
    )
    return "\n".join(parts)


def _format_time_roi_snapshot(time_roi_ctx: Optional[Dict[str, Any]]) -> str:
    if not time_roi_ctx:
        return ""
    s = time_roi_ctx.get("summary") or {}
    acts = time_roi_ctx.get("activities") or []
    act_str = ", ".join(
        f"{a.get('name')} ({a.get('hours')}h, {a.get('output_per_hour')} {a.get('output_unit')}/hr)"
        for a in acts[:6]
    )
    return (
        f"**Time ROI Data**: {s.get('total_hours', 0)}h tracked ({s.get('productive_hours', 0)}h productive, "
        f"**Time ROI: {s.get('time_roi_pct', 0)}%**). Activities: {act_str}."
    )


def _build_refusal_response(
    question: str,
    portfolio_ctx: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    snapshot = _format_portfolio_snapshot(portfolio_ctx)
    extra = f"\n\n{snapshot}" if snapshot else ""
    answer = (
        "### Educational Boundaries: Why I Cannot Give Trade Recommendations or Guarantees\n\n"
        "I have to politely decline giving a specific security pick or promising returns. "
        "Assetra is an **educational financial simulator**, not a registered financial advisor, and market returns "
        "always carry uncertainty and risk of loss.\n\n"
        "**What you can explore instead:**\n"
        "• **One factor to evaluate is** historical volatility, maximum drawdown, and Pearson correlation across your holdings.\n"
        "• **You may want to consider** testing different weight mixes inside the **Portfolio Simulator** or comparing conservative vs. growth baskets in **Scenario Comparison**.\n"
        "• Look at your **Diversification Score (HHI)** and **Sharpe Ratio** to understand risk-adjusted trade-offs without chasing predictions."
        + extra
    )
    return {
        "answer": ensure_required_closing(answer),
        "mode": "offline",
        "educational_concepts": ["Educational Boundaries", "Risk-Return Tradeoff", "No Guaranteed Returns"],
        "suggested_followups": [
            "What factors should I evaluate when comparing two allocations?",
            "Explain why diversification lowers single-asset risk.",
            "How is my current portfolio's Sharpe ratio calculated?",
        ],
    }


def _detect_history_topic(history: Optional[List[Dict[str, str]]]) -> str:
    """Inspect recent conversation history to resolve follow-up questions like 'why is that risky?'."""
    if not history:
        return ""
    recent_text = " ".join(m.get("content", "").lower() for m in history[-4:])
    if any(k in recent_text for k in ("crypto", "bitcoin", "btc", "ethereum", "eth", "sol")):
        return "crypto"
    if any(k in recent_text for k in ("gold", "bullion", "gold_sgb", "hedge")):
        return "gold"
    if any(k in recent_text for k in ("time roi", "coding", "meetings", "productivity")):
        return "time_roi"
    if any(k in recent_text for k in ("volatil", "standard deviation", "drawdown", "var ")):
        return "volatility"
    if any(k in recent_text for k in ("diversif", "hhi", "correlation")):
        return "diversification"
    return "portfolio"


def generate_intelligent_educational_response(
    question: str,
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    scenario_ctx: Optional[Dict[str, Any]] = None,
    asset_ctx: Optional[str] = None,
    time_roi_ctx: Optional[Dict[str, Any]] = None,
    history: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Any]:
    """
    Conversational, history-aware offline educational engine grounded in active portfolio
    and SQLite Time ROI metrics. Used when no API key is configured or Gemini is unavailable.
    """
    if is_advisory_or_guarantee_request(question):
        return _build_refusal_response(question, portfolio_ctx)

    q_lower = (question or "").lower()
    m = (portfolio_ctx.get("metrics") or {}) if portfolio_ctx else {}
    vol = m.get("annualized_volatility")
    var_95 = m.get("var_95")
    sharpe = m.get("sharpe_ratio")
    mdd = m.get("max_drawdown")
    hhi = m.get("herfindahl_index")
    div_score = m.get("diversification_score")
    risk_cat = m.get("risk_category", "Balanced")

    portfolio_block = _format_portfolio_snapshot(portfolio_ctx)
    time_block = _format_time_roi_snapshot(time_roi_ctx)

    # 0. Natural greetings & "what to do now" navigation help
    stripped_alpha = re.sub(r"[^a-z\s]", "", q_lower).strip()
    if stripped_alpha in {"hi", "hello", "hey", "ji", "hola", "namaste", "good morning", "good afternoon", "good evening", "yo"}:
        answer = (
            "### Hello! Ready to Explore Your Assetra Data\n\n"
            "I can explain your simulated multi-asset portfolio risk, diversification, scenario trade-offs, and weekly Time ROI metrics.\n\n"
            "• **Try asking**: *\"Why is my portfolio considered risky?\"*, *\"How does adding gold reduce volatility?\"*, or *\"Summarize my Time ROI activity metrics.\"*\n\n"
            + (portfolio_block + "\n\n" if portfolio_block else "")
            + (time_block if time_block else "")
        )
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "educational_concepts": ["Getting Started", "Portfolio Metrics", "Time ROI"],
            "suggested_followups": [
                "Why is my portfolio considered risky?",
                "What are the risks of investing heavily in cryptocurrency?",
                "Summarize my Time ROI activity metrics.",
            ],
        }

    if any(k in q_lower for k in ("what to do", "whay to do", "how to use", "what next", "guide me")):
        answer = (
            "### What You Can Explore Next in Assetra\n\n"
            "• **One factor to evaluate is** your risk contribution breakdown on the **Risk Analysis** page (Sharpe, 1-Day VaR, and Pearson correlation matrix).\n"
            "• **You may want to consider** adjusting asset weights or switching to **₹ / $ direct-amount mode** in **Portfolio Simulator** to see how HHI changes.\n"
            "• Compare conservative vs. growth baskets in **Scenario Comparison**, or log coding/learning hours in **Time ROI**.\n\n"
            + (portfolio_block + "\n\n" if portfolio_block else "")
            + (time_block if time_block else "")
        )
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "educational_concepts": ["Workflow Guide", "Risk Analysis", "Time ROI"],
            "suggested_followups": [
                "Why is my portfolio considered risky?",
                "How does diversification work?",
                "Summarize my Time ROI activity metrics.",
            ],
        }

    # Resolve short follow-up questions using prior conversation context
    is_followup = bool(history) and (
        len(q_lower.split()) <= 10
        and any(w in q_lower for w in ("that", "it", "why", "how", "more", "reduce", "those", "this", "explain"))
    )
    inferred_topic = _detect_history_topic(history) if is_followup else ""

    # 1. Follow-up or direct Cryptocurrency risk
    if "crypto" in q_lower or "bitcoin" in q_lower or "btc" in q_lower or inferred_topic == "crypto":
        educational_concepts = ["Cryptocurrency Volatility", "Drawdown Severity", "Position Sizing"]
        followup_note = (
            "Building on our earlier discussion, cryptocurrency assets carry elevated structural risk:\n\n"
            if inferred_topic == "crypto"
            else "Cryptocurrencies (such as BTC, ETH, and SOL) exhibit **Very High Risk** characteristics:\n\n"
        )
        answer = (
            f"### Why Cryptocurrencies Are Considered High Risk\n\n"
            + followup_note
            + "• **365-Day Volatility Scaling**: Because crypto trades 24/7 (365 days/year), annualized volatility frequently ranges between 50% and 90%.\n"
            "• **Deep Historical Drawdowns**: Crypto market cycles have experienced drawdowns exceeding -70% to -85%.\n"
            "• **One factor to evaluate is** sizing: **you may want to consider** testing small satellite weights (e.g., 2%–10%) in the simulator alongside lower-volatility assets like Gold.\n\n"
            + (portfolio_block or "")
        )
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "educational_concepts": educational_concepts,
            "suggested_followups": [
                "How does adding gold cushion volatility?",
                "Why is HHI concentration important in my active portfolio?",
                "How do VaR (95%) and Max Drawdown differ?",
            ],
        }

    # 2. Time ROI & Productivity follow-up or question
    if (
        any(k in q_lower for k in ("time roi", "productivity", "coding", "meeting", "hours", "activities"))
        or inferred_topic == "time_roi"
    ):
        educational_concepts = ["Time ROI Ratio", "Output per Hour", "Allocation Efficiency"]
        insight = time_roi_ctx.get("ai_insight", "") if time_roi_ctx else ""
        answer = (
            "### Educational Breakdown of Your Time ROI & Productivity\n\n"
            "Time ROI measures how much tracked time produces measurable output (**Productive Hours ÷ Total Tracked Hours**), "
            "alongside per-activity efficiency (**Measurable Output ÷ Time Invested**).\n\n"
            + (f"• {time_block}\n" if time_block else "")
            + (f"• **Computed Insight**: {insight}\n\n" if insight else "\n")
            + "**One factor to evaluate is** shifting low-output hours into high-output blocks; "
            "**you may want to consider** tracking how output per hour changes over the week."
            + (f"\n\n{portfolio_block}" if portfolio_block else "")
        )
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "educational_concepts": educational_concepts,
            "suggested_followups": [
                "How does my active investment portfolio look right now?",
                "Explain portfolio volatility and Sharpe ratio.",
            ],
        }

    # 3. Why risky / volatility / risk analysis
    if ("why" in q_lower and ("risk" in q_lower or "volatile" in q_lower)) or "volatil" in q_lower or inferred_topic == "volatility":
        educational_concepts = ["Annualized Volatility", "Value at Risk (VaR)", "Concentration (HHI)"]
        answer = (
            f"### Understanding Risk Profile ({risk_cat})\n\n"
            "Portfolio risk combines individual asset volatility, concentration across holdings (**HHI**), and cross-asset correlations:\n\n"
            "• **Annualized Volatility**: Standard deviation of daily returns scaled to the market calendar.\n"
            "• **1-Day VaR (95%)**: Historical threshold daily loss not exceeded 95% of trading days.\n"
            "• **Max Drawdown**: Largest historical peak-to-trough drop.\n"
            "• **One factor to evaluate is** capping highly volatile positions; **you may want to consider** simulating lower-correlation diversifiers such as Gold or broad Index Funds.\n\n"
            + (portfolio_block or "")
        )
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "educational_concepts": educational_concepts,
            "suggested_followups": [
                "How does diversification reduce VaR and drawdown?",
                "Compare two allocations in Scenario Comparison.",
                "Explain my Time ROI productivity data.",
            ],
        }

    # 4. Diversification / correlation / HHI / Gold
    if any(k in q_lower for k in ("diversif", "concentrat", "hhi", "correlat", "gold")) or inferred_topic in ("gold", "diversification"):
        educational_concepts = ["Diversification (HHI)", "Pearson Correlation", "Volatility Cushioning"]
        answer = (
            "### Diversification & Cross-Asset Correlation\n\n"
            "Diversification spreads capital across uncorrelated asset classes (equities, gold, mutual funds, forex, and small satellite holdings) "
            "so losses in one asset can be cushioned by stability elsewhere.\n\n"
            "• **HHI Concentration**: Lower Herfindahl-Hirschman Index values indicate smoother weight balance across assets.\n"
            "• **Gold's Role**: **One factor to evaluate is** Gold's historically low correlation to equities during market stress.\n"
            "• **You may want to consider** checking the **Risk Analysis** correlation heatmap for exact cross-asset numbers.\n\n"
            + (portfolio_block or "")
        )
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "educational_concepts": educational_concepts,
            "suggested_followups": [
                "Why is my portfolio considered risky?",
                "What are cryptocurrency risks?",
                "How do I interpret my Sharpe Ratio?",
            ],
        }

    # 5. Scenario comparison context
    if scenario_ctx or "compare" in q_lower or "scenario" in q_lower:
        educational_concepts = ["Scenario Analysis", "Sharpe Ratio", "Drawdown Tradeoff"]
        p_a = (scenario_ctx or {}).get("portfolio_a") or {}
        p_b = (scenario_ctx or {}).get("portfolio_b") or {}
        m_a = p_a.get("metrics") or {}
        m_b = p_b.get("metrics") or {}
        comp_lines = ""
        if m_a and m_b:
            comp_lines = (
                f"\n\n**Compared Portfolios**:\n"
                f"• **{p_a.get('name', 'Portfolio A')}**: Volatility {m_a.get('annualized_volatility')}%, Sharpe {m_a.get('sharpe_ratio')}, MDD {m_a.get('max_drawdown')}%\n"
                f"• **{p_b.get('name', 'Portfolio B')}**: Volatility {m_b.get('annualized_volatility')}%, Sharpe {m_b.get('sharpe_ratio')}, MDD {m_b.get('max_drawdown')}%"
            )
        answer = (
            "### Evaluating Hypothetical Scenarios\n\n"
            "When comparing strategies, **one factor to evaluate is** risk-adjusted return (**Sharpe Ratio**) alongside **Max Drawdown** rather than raw return alone. "
            "**You may want to consider** whether a strategy's historical dips match your comfort horizon."
            + comp_lines
            + (f"\n\n{portfolio_block}" if portfolio_block else "")
        )
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "educational_concepts": educational_concepts,
            "suggested_followups": [
                "Why does Sharpe ratio matter more than raw return?",
                "How does Gold affect drawdown?",
            ],
        }

    # 6. General grounded response
    educational_concepts = ["Portfolio Metrics", "Risk Management", "Educational Simulation"]
    answer = (
        f"### Educational Analysis: \"{question}\"\n\n"
        "In quantitative portfolio analysis, **one factor to evaluate is** how your asset weights balance expected compounding against volatility, VaR, and drawdown. "
        "**You may want to consider** testing small weight adjustments in the Portfolio Simulator to see how HHI concentration and risk contributions shift.\n\n"
        + (portfolio_block or "")
        + (f"\n\n{time_block}" if time_block else "")
    )
    return {
        "answer": ensure_required_closing(answer),
        "mode": "offline",
        "educational_concepts": educational_concepts,
        "suggested_followups": [
            "Why is my portfolio considered risky?",
            "How does diversification work?",
            "Summarize my Time ROI activity metrics.",
        ],
    }


def _build_openrouter_payload(
    question: str,
    grounding_context: str,
    model_name: str,
    history: Optional[List[Dict[str, str]]] = None,
    stream: bool = False,
) -> Dict[str, Any]:
    """Construct OpenAI-compatible chat completions payload for OpenRouter with capped history."""
    sys_text = SYSTEM_INSTRUCTION
    if grounding_context:
        sys_text = f"{SYSTEM_INSTRUCTION}\n\n=== VERIFIED ASSETRA DATA CONTEXT ===\n{grounding_context}"

    messages: List[Dict[str, str]] = [{"role": "system", "content": sys_text}]
    capped = (history or [])[-MAX_HISTORY_MESSAGES:]
    for msg in capped:
        role = "assistant" if msg.get("role") == "assistant" else "user"
        text = (msg.get("content") or "").strip()
        if text:
            messages.append({"role": role, "content": text})

    messages.append({"role": "user", "content": question})

    payload: Dict[str, Any] = {
        "model": model_name,
        "messages": messages,
        "temperature": 0.3,
        "max_tokens": 900,
    }
    if stream:
        payload["stream"] = True
    return payload


def _openrouter_headers(api_key: str) -> Dict[str, str]:
    return {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }


def _offline_result(base: Dict[str, Any]) -> Dict[str, Any]:
    return {
        **base,
        "mode": "offline",
        "provider": "offline",
        "model": None,
    }


async def answer_financial_query(
    question: str,
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    scenario_ctx: Optional[Dict[str, Any]] = None,
    asset_ctx: Optional[str] = None,
    time_roi_ctx: Optional[Dict[str, Any]] = None,
    history: Optional[List[Dict[str, str]]] = None,
) -> Dict[str, Any]:
    """
    Generate a conversational response using OpenRouter via backend .env settings,
    or gracefully fall back to the offline rule-based engine without exposing raw errors.
    """
    if is_advisory_or_guarantee_request(question):
        return _offline_result(_build_refusal_response(question, portfolio_ctx))

    api_key = get_openrouter_api_key()
    model_name = get_openrouter_model()
    if not api_key or not model_name:
        logger.info("OpenRouter not configured (missing key or model); using Offline mode.")
        return _offline_result(
            generate_intelligent_educational_response(
                question, portfolio_ctx, scenario_ctx, asset_ctx, time_roi_ctx, history
            )
        )

    grounding = build_grounding_context(portfolio_ctx, time_roi_ctx, scenario_ctx, asset_ctx)
    payload = _build_openrouter_payload(question, grounding, model_name, history, stream=False)

    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                OPENROUTER_API_URL,
                headers=_openrouter_headers(api_key),
                json=payload,
            )
            if resp.status_code == 200:
                data = resp.json()
                choices = data.get("choices") or []
                msg_obj = choices[0].get("message", {}) if choices else {}
                text = (msg_obj.get("content") or "").strip()
                if text:
                    used_model = (data.get("model") or model_name).strip()
                    return {
                        "answer": ensure_required_closing(text),
                        "mode": "openrouter",
                        "provider": "OpenRouter",
                        "model": used_model,
                        "educational_concepts": [
                            "Portfolio Analytics",
                            "Risk-Return Tradeoff",
                            "Educational Tutor",
                        ],
                        "suggested_followups": [
                            "Why is that risky for my current allocation?",
                            "What factors help evaluate diversification?",
                            "How does my Time ROI compare this week?",
                        ],
                    }
                logger.warning("OpenRouter returned empty response; falling back to Offline mode.")
            else:
                logger.warning(
                    "OpenRouter API unavailable (status %s); falling back to Offline mode.",
                    resp.status_code,
                )
    except Exception as exc:
        logger.warning(
            "OpenRouter request failed (%s); falling back to Offline mode.",
            type(exc).__name__,
        )

    return _offline_result(
        generate_intelligent_educational_response(
            question, portfolio_ctx, scenario_ctx, asset_ctx, time_roi_ctx, history
        )
    )


async def stream_financial_query(
    question: str,
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    scenario_ctx: Optional[Dict[str, Any]] = None,
    asset_ctx: Optional[str] = None,
    time_roi_ctx: Optional[Dict[str, Any]] = None,
    history: Optional[List[Dict[str, str]]] = None,
) -> AsyncGenerator[Dict[str, Any], None]:
    """
    Async generator yielding streaming word/token events:
    - {'type': 'meta', 'mode': 'openrouter'|'offline', 'provider': ..., 'model': ..., 'concepts': [...], 'followups': [...]}
    - {'type': 'chunk', 'text': '...'}
    - {'type': 'done', 'mode': ..., 'provider': ..., 'model': ..., 'answer': ..., 'concepts': [...], 'followups': [...]}
    """
    if is_advisory_or_guarantee_request(question):
        res = _offline_result(_build_refusal_response(question, portfolio_ctx))
        yield {
            "type": "meta",
            "mode": res["mode"],
            "provider": res["provider"],
            "model": res["model"],
            "concepts": res["educational_concepts"],
            "followups": res["suggested_followups"],
        }
        for token in re.findall(r"\S+\s*", res["answer"]):
            yield {"type": "chunk", "text": token}
            await asyncio.sleep(0.012)
        yield {
            "type": "done",
            "mode": res["mode"],
            "provider": res["provider"],
            "model": res["model"],
            "answer": res["answer"],
            "concepts": res["educational_concepts"],
            "followups": res["suggested_followups"],
        }
        return

    api_key = get_openrouter_api_key()
    model_name = get_openrouter_model()
    concepts = ["Portfolio Analytics", "Risk-Return Tradeoff", "Educational Tutor"]
    followups = [
        "Why is that risky for my current allocation?",
        "How can I evaluate diversification?",
        "Summarize my Time ROI metrics.",
    ]

    if api_key and model_name:
        grounding = build_grounding_context(portfolio_ctx, time_roi_ctx, scenario_ctx, asset_ctx)
        payload = _build_openrouter_payload(question, grounding, model_name, history, stream=True)
        accumulated = ""
        meta_sent = False
        used_model = model_name
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                async with client.stream(
                    "POST",
                    OPENROUTER_API_URL,
                    headers=_openrouter_headers(api_key),
                    json=payload,
                ) as resp:
                    if resp.status_code == 200:
                        async for line in resp.aiter_lines():
                            if not line or line.startswith(":") or not line.startswith("data:"):
                                continue
                            raw_json = line[5:].strip()
                            if not raw_json or raw_json == "[DONE]":
                                continue
                            try:
                                event_obj = json.loads(raw_json)
                            except Exception:
                                continue
                            if event_obj.get("error"):
                                logger.warning("OpenRouter SSE returned error event; using Offline fallback.")
                                break
                            if event_obj.get("model"):
                                used_model = str(event_obj["model"]).strip() or used_model
                            choices = event_obj.get("choices") or []
                            delta = choices[0].get("delta", {}) if choices else {}
                            piece = delta.get("content")
                            if isinstance(piece, str) and piece:
                                if not meta_sent:
                                    meta_sent = True
                                    yield {
                                        "type": "meta",
                                        "mode": "openrouter",
                                        "provider": "OpenRouter",
                                        "model": used_model,
                                        "concepts": concepts,
                                        "followups": followups,
                                    }
                                accumulated += piece
                                for token in re.findall(r"\S+\s*", piece) or [piece]:
                                    yield {"type": "chunk", "text": token}
                        if accumulated.strip():
                            final_text = ensure_required_closing(accumulated)
                            if len(final_text) > len(accumulated.strip()):
                                extra = final_text[len(accumulated.strip()):]
                                for token in re.findall(r"\S+\s*", extra):
                                    yield {"type": "chunk", "text": token}
                            yield {
                                "type": "done",
                                "mode": "openrouter",
                                "provider": "OpenRouter",
                                "model": used_model,
                                "answer": final_text,
                                "concepts": concepts,
                                "followups": followups,
                            }
                            return
                        logger.warning("OpenRouter stream produced empty text; using Offline fallback.")
                    else:
                        logger.warning(
                            "OpenRouter stream returned status %s; using Offline fallback.",
                            resp.status_code,
                        )
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning(
                "OpenRouter stream failed (%s); using Offline fallback.",
                type(exc).__name__,
            )
            if meta_sent and accumulated.strip():
                final_text = ensure_required_closing(accumulated)
                yield {
                    "type": "done",
                    "mode": "openrouter",
                    "provider": "OpenRouter",
                    "model": used_model,
                    "answer": final_text,
                    "concepts": concepts,
                    "followups": followups,
                }
                return

    # Fallback: Offline rule-based streaming word-by-word
    fallback = _offline_result(
        generate_intelligent_educational_response(
            question, portfolio_ctx, scenario_ctx, asset_ctx, time_roi_ctx, history
        )
    )
    yield {
        "type": "meta",
        "mode": "offline",
        "provider": "offline",
        "model": None,
        "concepts": fallback["educational_concepts"],
        "followups": fallback["suggested_followups"],
    }
    for token in re.findall(r"\S+\s*", fallback["answer"]):
        yield {"type": "chunk", "text": token}
        await asyncio.sleep(0.015)

    yield {
        "type": "done",
        "mode": "offline",
        "provider": "offline",
        "model": None,
        "answer": fallback["answer"],
        "concepts": fallback["educational_concepts"],
        "followups": fallback["suggested_followups"],
    }
