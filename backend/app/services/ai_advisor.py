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

OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions"
MOCK_OPENROUTER_MODEL = "mock/openrouter-model"

GOLD_SGB_CONTEXT_NOTE = (
    "Gold 24K (benchmark), derived from COMEX gold futures × USD/INR, not an actual Sovereign Gold Bond"
)
GOLD_SGB_ANSWER_LABEL = (
    "Gold 24K (benchmark), derived from COMEX gold futures × USD/INR"
)

REQUIRED_CLOSING = (
    "Assetra provides educational and simulated insights, not guaranteed investment advice."
)

SYSTEM_INSTRUCTION = """
You are ASSETRA AI, a conversational educational financial analysis tutor inside Assetra.
Your mission is to help students and retail learners understand their simulated portfolio metrics, risk concepts, and Time ROI data in simple, plain words.

STRICT GROUNDING, INSTRUMENT & FORMAT RULES:
1. EDUCATIONAL ONLY: Explain and teach concepts clearly. Never act as a registered financial advisor.
2. NEVER SAY "BUY" OR "SELL" AS A RECOMMENDATION: Never instruct the user what security to purchase or exit. Instead, use neutral framing such as "you may want to consider" or "one factor to evaluate is".
3. NEVER PROMISE OR IMPLY FUTURE RETURNS: Market movements are uncertain. NEVER call CAGR "expected CAGR" — always write "historical CAGR (past data)" and make clear past backtest data never implies future returns.
4. DECLINE TRADE TIPS & GUARANTEES: If asked for a stock/crypto tip, what to trade, or a guaranteed profit, politely decline, explain why (educational sandbox, uncertainty, individual suitability), and point to metrics they can evaluate.
5. PORTFOLIO NUMBERS ONLY + EXACT PRECISION + SEPARATE GENERAL BACKGROUND:
   - Use ONLY the provided portfolio, asset, and Time ROI data for EVERY number, percentage, price, weight, volatility, VaR, Sharpe, drawdown, HHI, or historical CAGR (past data). Never invent statistics, ranges, or external percentages.
   - ALWAYS copy the exact unrounded strings from "exact_display_strings" verbatim (for example write 12.85% not 12.9%, 8.89% not 8.9%, 0.19 not 0.18). Never round or approximate any number.
   - Any general educational background (such as typical market mechanics, asset-class behavior, or company/sector concepts) MUST be placed under its own short heading exactly titled: General background (not from your portfolio) — with NO numbers or percentages inside that section unless Assetra provided them below.
6. REAL ASSET DESCRIPTIONS ONLY (ESPECIALLY GOLD_SGB):
   - Use ONLY each asset's real "description" provided below. Never add instrument features that are NOT in that description (do NOT mention lock-in, holding timeframe, interest, coupons, or maturity rules).
   - Database fact for GOLD_SGB: "Gold 24K (benchmark), derived from COMEX gold futures × USD/INR, not an actual Sovereign Gold Bond". In your user-facing answer, describe GOLD_SGB using ONLY this exact phrase: Gold 24K (benchmark), derived from COMEX gold futures × USD/INR — and NEVER write the words "Sovereign Gold Bond", "lock-in", or "coupon".
7. SHORT & SIMPLE BY DEFAULT:
   - Unless the user explicitly asks for detail or a table, reply with 3 to 5 short, plain-word bullet points starting with "• ", no Markdown tables, include the brief "General background (not from your portfolio)" section when explaining a concept, and end with the line "Want the detailed version?" right before the closing sentence.
8. CONVERSATION CONTINUITY: Use prior conversation turns to answer follow-ups (including "yes" / "detailed version" when expanding a previous short answer).
9. REQUIRED ENDING: End every answer with the exact sentence:
"Assetra provides educational and simulated insights, not guaranteed investment advice."
10. NONSENSE OR UNRELATED INPUTS: If the user enters random/meaningless text (e.g. "erfcghb", "asdfgh", "qwerty123") or asks a question completely unrelated to finance, Assetra portfolios, market risk, or Time ROI, do NOT guess an intent or dump portfolio numbers — reply in 1-2 short sentences asking them to rephrase or ask about portfolio risk, volatility, diversification, GOLD_SGB, crypto risk, or Time ROI, then end with the closing sentence.
""".strip()

_RATE_BUCKETS: Dict[str, deque] = {}
_OPENROUTER_RUNTIME_STATE: Dict[str, Any] = {
    "last_outcome": None,  # None | "openrouter" | "fallback"
    "error_code": None,    # None | "401" | "403" | "429" | "timeout" | "network" | "empty" | "malformed" | "server_error"
    "reason": "",
    "updated_at": 0.0,
}


def reset_rate_limiter() -> None:
    """Clear in-memory rate limit buckets (used in automated tests)."""
    _RATE_BUCKETS.clear()


def reset_runtime_status() -> None:
    """Clear cached OpenRouter runtime status (used in automated tests)."""
    _OPENROUTER_RUNTIME_STATE.update(
        {
            "last_outcome": None,
            "error_code": None,
            "reason": "",
            "updated_at": 0.0,
        }
    )


def _record_openrouter_outcome(
    success: bool, error_code: Optional[str] = None, reason: str = ""
) -> None:
    """Record sanitized live OpenRouter outcome (never storing API keys or raw payloads)."""
    _OPENROUTER_RUNTIME_STATE["last_outcome"] = "openrouter" if success else "fallback"
    _OPENROUTER_RUNTIME_STATE["error_code"] = None if success else error_code
    _OPENROUTER_RUNTIME_STATE["reason"] = "" if success else reason
    _OPENROUTER_RUNTIME_STATE["updated_at"] = time.monotonic()


def get_runtime_status() -> Dict[str, Any]:
    """Return single authoritative runtime provider status combining config and latest live outcome."""
    has_key = bool(get_openrouter_api_key())
    model_name = get_openrouter_model()
    configured = bool(has_key and model_name)
    if not configured:
        reason = (
            "OPENROUTER_API_KEY is set, but OPENROUTER_MODEL is empty in backend/.env; running in built-in Offline mode."
            if has_key and not model_name
            else "No OPENROUTER_API_KEY and OPENROUTER_MODEL set in backend/.env; running in built-in Offline mode."
        )
        return {
            "provider": "offline",
            "model": None,
            "configured": False,
            "openrouter_key_present": has_key,
            "openrouter_model": model_name,
            "effective_mode": "offline",
            "fallback_active": False,
            "error_code": None,
            "fallback_hint": reason,
        }

    fallback_active = _OPENROUTER_RUNTIME_STATE.get("last_outcome") == "fallback"
    err_code = _OPENROUTER_RUNTIME_STATE.get("error_code")
    err_reason = _OPENROUTER_RUNTIME_STATE.get("reason") or (
        f"OpenRouter unavailable ({err_code}); running in built-in Offline mode."
        if fallback_active
        else ""
    )
    if fallback_active:
        return {
            "provider": "offline",
            "model": model_name,
            "configured": True,
            "openrouter_key_present": has_key,
            "openrouter_model": model_name,
            "effective_mode": "offline",
            "fallback_active": True,
            "error_code": err_code,
            "fallback_hint": err_reason,
        }

    return {
        "provider": "OpenRouter",
        "model": model_name,
        "configured": True,
        "openrouter_key_present": has_key,
        "openrouter_model": model_name,
        "effective_mode": "openrouter",
        "fallback_active": False,
        "error_code": None,
        "fallback_hint": f"OpenRouter active ({model_name}); if any response falls back to Offline mode, the upstream model was unavailable or rate-limited.",
    }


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


def sanitize_answer_language(text: str) -> str:
    """Enforce wording guardrails on any generated response (no 'expected CAGR', 'Sovereign Gold Bond', or 'lock-in')."""
    cleaned = (text or "").strip()
    if not cleaned:
        return cleaned
    cleaned = re.sub(
        r"\bexpected\s+cagr\b",
        "historical CAGR (past data)",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(
        r"\bnot\s+an?\s+(?:actual\s+)?sovereign\s+gold\s+bonds?\b",
        "a derived bullion benchmark",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(
        r"\bsovereign\s+gold\s+bonds?\b",
        GOLD_SGB_ANSWER_LABEL,
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(
        r"\block[- ]?in(?:s|\s+periods?)?\b",
        "holding restrictions",
        cleaned,
        flags=re.IGNORECASE,
    )
    return cleaned


def ensure_required_closing(text: str) -> str:
    """Sanitize answer language and guarantee the required educational disclaimer closes every answer."""
    cleaned = sanitize_answer_language(text)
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


def _wants_detailed_answer(question: str, history: Optional[List[Dict[str, str]]] = None) -> bool:
    q = (question or "").lower().strip()
    if re.search(
        r"\b(?:detail|detailed|details|table|breakdown|full\s+version|in[- ]depth|elaborate)\b",
        q,
        flags=re.IGNORECASE,
    ):
        return True
    if history and q in {"yes", "yes please", "sure", "ok", "okay", "show me", "please"}:
        last_assistant = next(
            (m.get("content", "") for m in reversed(history) if m.get("role") == "assistant"),
            "",
        )
        if "want the detailed version?" in last_assistant.lower():
            return True
    return False


def _asset_label(symbol: str, alloc: Optional[Dict[str, Any]] = None) -> str:
    sym = (symbol or "").upper()
    if sym == "GOLD_SGB":
        return GOLD_SGB_ANSWER_LABEL
    if alloc and alloc.get("name"):
        return str(alloc["name"])
    return sym


def build_grounding_context(
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    time_roi_ctx: Optional[Dict[str, Any]] = None,
    scenario_ctx: Optional[Dict[str, Any]] = None,
    asset_ctx: Optional[str] = None,
    asset_catalog: Optional[Dict[str, Dict[str, Any]]] = None,
    question: Optional[str] = None,
) -> str:
    """Assemble compact, structured portfolio, real asset descriptions, and Time ROI facts for model grounding."""
    sections: List[str] = []

    if portfolio_ctx:
        m = portfolio_ctx.get("metrics") or {}
        allocs = portfolio_ctx.get("allocations") or []
        holdings_summary = []
        for a in allocs:
            sym = a.get("symbol")
            cat_info = (asset_catalog or {}).get(sym, {})
            real_desc = a.get("description") or cat_info.get("description") or ""
            if sym == "GOLD_SGB" and GOLD_SGB_CONTEXT_NOTE.lower() not in real_desc.lower():
                real_desc = GOLD_SGB_CONTEXT_NOTE
            holdings_summary.append(
                {
                    "symbol": sym,
                    "name": a.get("name") or cat_info.get("name") or sym,
                    "category": a.get("category") or cat_info.get("category"),
                    "weight_pct": a.get("weight_pct"),
                    "native_price": a.get("native_price") or cat_info.get("current_price"),
                    "currency": a.get("native_currency") or cat_info.get("currency"),
                    "market_calendar": a.get("market_calendar") or cat_info.get("market_calendar"),
                    "data_source": a.get("data_source", "synthetic"),
                    "description": real_desc,
                }
            )
        portfolio_facts = {
            "id": portfolio_ctx.get("id"),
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
                "historical_cagr_past_data": m.get("expected_cagr"),
                "total_value": m.get("total_value"),
                "total_pnl_pct": m.get("total_pnl_pct"),
                "todays_indicative_value": portfolio_ctx.get("todays_value"),
                "diversification_score": m.get("diversification_score"),
                "risk_category": m.get("risk_category"),
            },
            "exact_display_strings": {
                "portfolio_name": portfolio_ctx.get("name"),
                "total_value": (
                    f"{'$' if str(portfolio_ctx.get('currency', 'INR')).upper() == 'USD' else '₹'}{m.get('total_value'):,.2f}"
                    if isinstance(m.get("total_value"), (int, float))
                    else None
                ),
                "historical_cagr_past_data": f"{m.get('expected_cagr')}%" if m.get("expected_cagr") is not None else None,
                "annualized_volatility": f"{m.get('annualized_volatility')}%" if m.get("annualized_volatility") is not None else None,
                "sharpe_ratio": str(m.get("sharpe_ratio")) if m.get("sharpe_ratio") is not None else None,
                "max_drawdown": f"{m.get('max_drawdown')}%" if m.get("max_drawdown") is not None else None,
                "var_95": f"{m.get('var_95')}%" if m.get("var_95") is not None else None,
                "herfindahl_index": str(m.get("herfindahl_index")) if m.get("herfindahl_index") is not None else None,
                "diversification_score": f"{m.get('diversification_score')}/100" if m.get("diversification_score") is not None else None,
            },
            "weights_and_holdings": holdings_summary,
        }
        sections.append(
            f"[Active Portfolio Data (Matches Dashboard SQLite Calculations)]:\n{json.dumps(portfolio_facts, indent=2)}"
        )

    # Also include real asset descriptions for explicitly referenced symbols or GOLD_SGB
    referenced_assets: List[Dict[str, Any]] = []
    if asset_catalog:
        q_upper = (question or "").upper()
        for sym, info in asset_catalog.items():
            matches_ctx = asset_ctx and sym == asset_ctx.upper()
            matches_q = sym in q_upper or (sym == "GOLD_SGB" and "GOLD" in q_upper)
            if matches_ctx or matches_q:
                desc = info.get("description") or ""
                if sym == "GOLD_SGB" and GOLD_SGB_CONTEXT_NOTE.lower() not in desc.lower():
                    desc = GOLD_SGB_CONTEXT_NOTE
                referenced_assets.append(
                    {
                        "symbol": sym,
                        "name": info.get("name"),
                        "category": info.get("category"),
                        "current_price": info.get("current_price"),
                        "currency": info.get("currency"),
                        "market_calendar": info.get("market_calendar"),
                        "description": desc,
                    }
                )
    elif (asset_ctx and asset_ctx.upper() == "GOLD_SGB") or (
        question and ("GOLD_SGB" in question.upper() or "GOLD" in question.upper())
    ):
        referenced_assets.append(
            {
                "symbol": "GOLD_SGB",
                "name": "Gold 24K (benchmark)",
                "category": "Gold",
                "description": GOLD_SGB_CONTEXT_NOTE,
            }
        )

    if referenced_assets:
        sections.append(
            f"[Real Asset Descriptions (Use Only Stated Facts, Do Not Invent Features)]:\n{json.dumps(referenced_assets, indent=2)}"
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

    if asset_ctx and not referenced_assets:
        sections.append(f"[Selected Asset Symbol]: {asset_ctx}")

    return "\n\n".join(sections)


def _format_holdings_brief(portfolio_ctx: Optional[Dict[str, Any]]) -> str:
    if not portfolio_ctx:
        return ""
    allocs = portfolio_ctx.get("allocations") or []
    parts = []
    for a in allocs[:8]:
        sym = a.get("symbol", "")
        wt = a.get("weight_pct")
        if sym == "GOLD_SGB":
            parts.append(f"GOLD_SGB — {GOLD_SGB_ANSWER_LABEL} ({wt}%)")
        else:
            parts.append(f"{sym} ({wt}%)")
    return ", ".join(parts)


def _format_portfolio_bullets(
    portfolio_ctx: Optional[Dict[str, Any]], detailed: bool = False
) -> List[str]:
    if not portfolio_ctx:
        return []
    m = portfolio_ctx.get("metrics") or {}
    name = portfolio_ctx.get("name") or "Active Portfolio"
    ccy = "$" if str(portfolio_ctx.get("currency", "INR")).upper() == "USD" else "₹"
    total_val = m.get("total_value")
    cagr = m.get("expected_cagr")
    vol = m.get("annualized_volatility")
    sharpe = m.get("sharpe_ratio")
    var_95 = m.get("var_95")
    mdd = m.get("max_drawdown")
    hhi = m.get("herfindahl_index")
    div_score = m.get("diversification_score")
    todays_val = portfolio_ctx.get("todays_value")
    holdings = _format_holdings_brief(portfolio_ctx)

    bullets: List[str] = []
    val_part = f"{ccy}{total_val:,.2f}" if isinstance(total_val, (int, float)) else "N/A"
    bullets.append(
        f"• **{name}**: Backtest value {val_part}, historical CAGR (past data): {cagr}%, Volatility: {vol}%, Sharpe: {sharpe}."
    )
    if detailed:
        bullets.append(
            f"• **Risk & Spread**: Max Drawdown {mdd}%, 1-Day VaR (95%) {var_95}%, Diversification {div_score}/100 (HHI: {hhi})."
        )
        if isinstance(todays_val, (int, float)):
            bullets.append(
                f"• **Today's Value (Latest Quotes)**: {ccy}{todays_val:,.2f}."
            )
    else:
        bullets.append(
            f"• **Downside & Concentration**: Max Drawdown {mdd}%, 1-Day VaR (95%) {var_95}%, HHI {hhi}."
        )
    if holdings:
        bullets.append(f"• **Holdings**: {holdings}.")
    return bullets


def _format_holdings_table(portfolio_ctx: Optional[Dict[str, Any]]) -> str:
    if not portfolio_ctx:
        return ""
    allocs = portfolio_ctx.get("allocations") or []
    if not allocs:
        return ""
    rows = [
        "| Symbol | Description | Weight % |",
        "| :--- | :--- | ---: |",
    ]
    for a in allocs:
        sym = a.get("symbol", "")
        desc = (
            GOLD_SGB_ANSWER_LABEL
            if sym == "GOLD_SGB"
            else (a.get("name") or a.get("category") or sym)
        )
        rows.append(f"| {sym} | {desc} | {a.get('weight_pct', 0)}% |")
    return "\n".join(rows)


def _format_time_roi_bullet(time_roi_ctx: Optional[Dict[str, Any]]) -> str:
    if not time_roi_ctx:
        return ""
    s = time_roi_ctx.get("summary") or {}
    return (
        f"• **Time ROI**: {s.get('time_roi_pct', 0)}% ({s.get('productive_hours', 0)}h productive out of "
        f"{s.get('total_hours', 0)}h tracked)."
    )


def _build_refusal_response(
    question: str,
    portfolio_ctx: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    p_bullets = _format_portfolio_bullets(portfolio_ctx, detailed=False)[:1]
    bullets = [
        "• I have to politely decline giving direct security picks or promising returns — Assetra is an educational sandbox, not a financial advisor.",
        "• **One factor to evaluate is** historical volatility, Max Drawdown, and Sharpe Ratio across your current mix.",
        "• **You may want to consider** testing weight changes in **Portfolio Simulator** or comparing strategies in **Scenario Comparison**.",
        *p_bullets,
    ]
    answer = (
        "### Educational Boundaries: No Trade Tips or Guarantees\n\n"
        + "\n".join(bullets)
        + "\n\nWant the detailed version?"
    )
    return {
        "answer": ensure_required_closing(answer),
        "mode": "offline",
        "provider": "offline",
        "model": None,
        "educational_concepts": ["Educational Boundaries", "Risk-Return Tradeoff", "No Guaranteed Returns"],
        "suggested_followups": [
            "What factors should I evaluate when comparing two allocations?",
            "Explain why diversification lowers single-asset risk.",
            "Want the detailed version?",
        ],
    }


_CRYPTO_TOPIC_RE = re.compile(
    r"\b(?:crypto|cryptocurrency|cryptocurrencies|bitcoin|btc|ethereum|eth|solana|sol)\b",
    re.IGNORECASE,
)
_TIME_ROI_TOPIC_RE = re.compile(
    r"\b(?:time\s*roi|productivity|productive\s+hours?|output\s+per\s+hour|(?:tracked|weekly|work)\s+(?:hours?|activit(?:y|ies))|activity\s+metrics|(?:coding|meeting)\s+(?:hours?|output|roi))\b",
    re.IGNORECASE,
)
_GOLD_DIV_TOPIC_RE = re.compile(
    r"\b(?:gold_sgb|gold|bullion|diversif\w*|concentrat\w*|herfindahl|hhi|correlat\w*|hedge|hedging|hedged|rebalanc\w*)\b",
    re.IGNORECASE,
)
_RISK_METRICS_TOPIC_RE = re.compile(
    r"\b(?:volatil\w*|drawdown|max\s+drawdown|var|value\s+at\s+risk|sharpe|cagr|standard\s+deviation|std\s+dev|downside|my\s+portfolio|portfolio\s+risk|portfolio\s+metrics|portfolio\s+performance|active\s+portfolio)\b",
    re.IGNORECASE,
)
_RISK_PREDICATE_RE = re.compile(r"\b(?:risk|risky|risks)\b", re.IGNORECASE)
_SCENARIO_TOPIC_RE = re.compile(
    r"\b(?:scenarios?|what[- ]?if|compare\s+(?:portfolios?|mix(?:es)?|allocations?|scenarios?))\b",
    re.IGNORECASE,
)
_PORTFOLIO_GENERAL_RE = re.compile(
    r"\b(?:portfolio|holdings?|allocations?|backtest|(?:portfolio|historical|expected|past|annual|total|asset)\s+returns?|pnl|starter\s+portfolio|mutual\s+funds?|etfs?|nav|equit(?:y|ies)|stocks?|forex|simulat\w*|personalized\s+plan|ml\s+insights|k[- ]?means|asset\s+mix)\b",
    re.IGNORECASE,
)
_FOLLOWUP_EXACT_SET = {
    "yes",
    "yes please",
    "sure",
    "ok",
    "okay",
    "show me",
    "please",
    "more",
    "more please",
    "tell me more",
    "more details",
    "detailed version",
    "full version",
    "go on",
    "continue",
    "elaborate",
    "explain more",
    "why",
    "why?",
    "how",
    "how?",
    "how come",
    "why so",
}
_FOLLOWUP_PHRASE_RES = (
    re.compile(
        r"^(?:and\s+|but\s+|so\s+)?(?:why|how)\s+(?:is|are|was|were|does|do|can|would|could|did)\s+(?:that|it|this|those)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"^(?:please\s+|can you\s+|could you\s+)?(?:explain|clarify|elaborate\s+on|expand\s+on|break\s+down|summarize)\s+(?:that|it|this|those)(?:\s+(?:further|more|simply|briefly|in\s+detail))?[\?\.\!]*$",
        re.IGNORECASE,
    ),
    re.compile(
        r"^(?:and\s+)?(?:what|how)\s+about\s+(?:that|it|this|those)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"^(?:tell me more about|more on)\s+(?:that|it|this|those)\b",
        re.IGNORECASE,
    ),
)


def _question_mentions_catalog_symbol(
    question: str,
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    asset_catalog: Optional[Dict[str, Dict[str, Any]]] = None,
) -> bool:
    tokens = set(re.findall(r"[A-Z0-9_]{2,}", (question or "").upper()))
    if not tokens:
        return False
    known_symbols = set((asset_catalog or {}).keys())
    for alloc in (portfolio_ctx or {}).get("allocations") or []:
        sym = alloc.get("symbol")
        if sym:
            known_symbols.add(str(sym).upper())
    return bool(tokens & known_symbols)


def _classify_explicit_topic(
    question: str,
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    scenario_ctx: Optional[Dict[str, Any]] = None,
    asset_ctx: Optional[str] = None,
    asset_catalog: Optional[Dict[str, Dict[str, Any]]] = None,
    include_generic_risk: bool = True,
) -> str:
    """Classify the explicit financial topic of a single user turn using whole-word boundaries."""
    q = (question or "").strip()
    if not q:
        return ""
    if _CRYPTO_TOPIC_RE.search(q):
        return "crypto"
    if _TIME_ROI_TOPIC_RE.search(q):
        return "time_roi"
    if _GOLD_DIV_TOPIC_RE.search(q) or (asset_ctx and asset_ctx.upper() == "GOLD_SGB"):
        return "gold"
    if _SCENARIO_TOPIC_RE.search(q) or scenario_ctx:
        return "scenario"
    if _RISK_METRICS_TOPIC_RE.search(q):
        return "volatility"
    if include_generic_risk and _RISK_PREDICATE_RE.search(q):
        return "volatility"
    if (
        _PORTFOLIO_GENERAL_RE.search(q)
        or asset_ctx
        or _question_mentions_catalog_symbol(q, portfolio_ctx, asset_catalog)
    ):
        return "portfolio"
    return ""


def _is_genuine_followup(question: str, history: Optional[List[Dict[str, str]]]) -> bool:
    """Return True only for short, unmistakable contextual follow-ups referencing the previous turn."""
    if not history:
        return False
    q_norm = re.sub(r"\s+", " ", (question or "").strip().lower())
    q_plain = re.sub(r"[\?\.\!]+$", "", q_norm).strip()
    if q_norm in _FOLLOWUP_EXACT_SET or q_plain in _FOLLOWUP_EXACT_SET:
        return True
    if len(q_plain.split()) > 12:
        return False
    return any(pat.search(q_norm) for pat in _FOLLOWUP_PHRASE_RES)


def _detect_history_topic(
    history: Optional[List[Dict[str, str]]],
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    asset_catalog: Optional[Dict[str, Dict[str, Any]]] = None,
) -> str:
    """Inspect only prior USER messages (most recent first) to resolve contextual follow-ups."""
    if not history:
        return ""
    for msg in reversed(history[-MAX_HISTORY_MESSAGES:]):
        if msg.get("role") != "user":
            continue
        topic = _classify_explicit_topic(
            msg.get("content", ""),
            portfolio_ctx=portfolio_ctx,
            asset_catalog=asset_catalog,
            include_generic_risk=True,
        )
        if topic:
            return topic
    return ""


def _build_clarification_response() -> Dict[str, Any]:
    """Return a concise clarification when input is gibberish, unclear, or unrelated to Assetra."""
    answer = (
        "I'm not sure what you mean — I didn't recognize a question about your Assetra portfolio, "
        "market risk concepts, or Time ROI.\n\n"
        "Could you rephrase your question or be a little more specific? For example, you can ask "
        "about portfolio volatility, diversification, `GOLD_SGB`, cryptocurrency risk, or Time ROI."
    )
    return {
        "answer": ensure_required_closing(answer),
        "mode": "offline",
        "provider": "offline",
        "model": None,
        "educational_concepts": ["Clarification Needed"],
        "suggested_followups": [
            "Why is my portfolio risky?",
            "How does diversification work?",
            "How does Time ROI work?",
        ],
    }


def _finish_short_or_detailed(
    title: str,
    data_bullets: List[str],
    background_bullets: Optional[List[str]] = None,
    detailed: bool = False,
    table_block: str = "",
) -> str:
    sections = [f"### {title}", "\n".join(data_bullets[:5])]
    if detailed and table_block:
        sections.append(table_block)
    if background_bullets:
        sections.append("**General background (not from your portfolio)**\n" + "\n".join(background_bullets[:2]))
    if not detailed:
        sections.append("Want the detailed version?")
    return "\n\n".join(s for s in sections if s.strip())


def generate_intelligent_educational_response(
    question: str,
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    scenario_ctx: Optional[Dict[str, Any]] = None,
    asset_ctx: Optional[str] = None,
    time_roi_ctx: Optional[Dict[str, Any]] = None,
    history: Optional[List[Dict[str, str]]] = None,
    asset_catalog: Optional[Dict[str, Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """
    Conversational, concise, grounded offline educational engine matching live Dashboard metrics
    and SQLite Time ROI metrics. Used when OpenRouter is unconfigured or unavailable.
    """
    if is_advisory_or_guarantee_request(question):
        return _build_refusal_response(question, portfolio_ctx)

    q_lower = (question or "").lower()
    detailed = _wants_detailed_answer(question, history)
    m = (portfolio_ctx.get("metrics") or {}) if portfolio_ctx else {}
    vol = m.get("annualized_volatility")
    var_95 = m.get("var_95")
    sharpe = m.get("sharpe_ratio")
    mdd = m.get("max_drawdown")
    hhi = m.get("herfindahl_index")
    cagr = m.get("expected_cagr")
    div_score = m.get("diversification_score")
    risk_cat = m.get("risk_category", "Balanced")

    p_bullets = _format_portfolio_bullets(portfolio_ctx, detailed=detailed)
    t_bullet = _format_time_roi_bullet(time_roi_ctx)
    table_block = _format_holdings_table(portfolio_ctx) if detailed else ""

    # 0. Natural greetings
    stripped_alpha = re.sub(r"[^a-z\s]", "", q_lower).strip()
    if stripped_alpha in {"hi", "hello", "hey", "ji", "hola", "namaste", "good morning", "good afternoon", "good evening", "yo"}:
        bullets = p_bullets[:2] + ([t_bullet] if t_bullet else [])
        if not bullets:
            bullets = ["• Ready to explain your portfolio risk, holdings, and Time ROI metrics."]
        bullets.append("• Ask why your mix behaves the way it does, or how any holding affects swings.")
        answer = _finish_short_or_detailed("Hello! Here Is Your Assetra Snapshot", bullets, detailed=detailed)
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "provider": "offline",
            "model": None,
            "educational_concepts": ["Getting Started", "Portfolio Metrics", "Time ROI"],
            "suggested_followups": [
                "Why is my portfolio considered risky?",
                "What are the risks of investing heavily in cryptocurrency?",
                "Summarize my Time ROI activity metrics.",
            ],
        }

    if re.search(r"\b(?:what to do|whay to do|how to use|what next|guide me)\b", q_lower):
        bullets = [
            "• **One factor to evaluate is** your Volatility, Sharpe Ratio, and 1-Day VaR (95%) on **Risk Analysis**.",
            "• **You may want to consider** adjusting weights in **Portfolio Simulator** or comparing mixes in **Scenario Comparison**.",
            *p_bullets[:2],
        ]
        if t_bullet and len(bullets) < 5:
            bullets.append(t_bullet)
        answer = _finish_short_or_detailed("What You Can Explore Next in Assetra", bullets, detailed=detailed, table_block=table_block)
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "provider": "offline",
            "model": None,
            "educational_concepts": ["Workflow Guide", "Risk Analysis", "Time ROI"],
            "suggested_followups": [
                "Why is my portfolio considered risky?",
                "How does diversification work?",
                "Summarize my Time ROI activity metrics.",
            ],
        }

    # Explicit intent in the current question ALWAYS takes precedence over conversation history.
    explicit_subject = _classify_explicit_topic(
        question,
        portfolio_ctx=portfolio_ctx,
        scenario_ctx=scenario_ctx,
        asset_ctx=asset_ctx,
        asset_catalog=asset_catalog,
        include_generic_risk=False,
    )
    if explicit_subject:
        topic = explicit_subject
    elif _is_genuine_followup(question, history):
        topic = _detect_history_topic(
            history,
            portfolio_ctx=portfolio_ctx,
            asset_catalog=asset_catalog,
        )
        if not topic and _RISK_PREDICATE_RE.search(q_lower):
            topic = "volatility"
    elif _RISK_PREDICATE_RE.search(q_lower):
        topic = "volatility"
    else:
        return _build_clarification_response()

    if not topic:
        return _build_clarification_response()

    # 1. Cryptocurrency risk
    if topic == "crypto":
        allocs = (portfolio_ctx or {}).get("allocations") or []
        crypto_allocs = [a for a in allocs if "crypto" in str(a.get("category", "")).lower()]
        crypto_note = (
            "• **Your Crypto Holdings**: "
            + ", ".join(f"{a.get('symbol')} ({a.get('weight_pct')}%)" for a in crypto_allocs)
            + "."
            if crypto_allocs
            else "• **Your Portfolio Context**: No cryptocurrency weighting is present in the active holdings."
        )
        bullets = [
            crypto_note,
            *p_bullets[:2],
        ]
        if detailed and p_bullets[2:]:
            bullets.extend(p_bullets[2:])
        bg = [
            "• Building on cryptocurrency risk, digital assets trade continuously around the clock, which can amplify price swings and deeper market drops.",
            "• **One factor to evaluate is** position size: **you may want to consider** testing small crypto weights alongside steadier assets in Portfolio Simulator.",
        ]
        answer = _finish_short_or_detailed(
            "Cryptocurrency Risk & Your Portfolio",
            bullets,
            background_bullets=bg,
            detailed=detailed,
            table_block=table_block,
        )
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "provider": "offline",
            "model": None,
            "educational_concepts": ["Cryptocurrency Volatility", "Position Sizing", "Portfolio Metrics"],
            "suggested_followups": [
                "Want the detailed version?",
                "How does adding gold cushion volatility?",
                "Why is HHI concentration important in my active portfolio?",
            ],
        }

    # 2. Time ROI & Productivity
    if topic == "time_roi":
        acts = (time_roi_ctx or {}).get("activities") or []
        top_act = acts[0] if acts else None
        bullets = [t_bullet or "• **Time ROI**: Tracked weekly hours and output per hour live in Time ROI."]
        if top_act:
            bullets.append(
                f"• **Sample Activity**: {top_act.get('name')} ({top_act.get('hours')}h, {top_act.get('output_per_hour')} {top_act.get('output_unit')}/hr)."
            )
        if detailed and len(acts) > 1:
            for a in acts[1:3]:
                bullets.append(
                    f"• **Activity**: {a.get('name')} ({a.get('hours')}h, {a.get('output_per_hour')} {a.get('output_unit')}/hr)."
                )
        bullets.extend(p_bullets[:2])
        bg = [
            "• **One factor to evaluate is** moving low-output hours into high-output work; **you may want to consider** reviewing weekly output per hour in Time ROI.",
        ]
        answer = _finish_short_or_detailed(
            "Your Time ROI & Portfolio Summary",
            bullets,
            background_bullets=bg,
            detailed=detailed,
        )
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "provider": "offline",
            "model": None,
            "educational_concepts": ["Time ROI Ratio", "Output per Hour", "Allocation Efficiency"],
            "suggested_followups": [
                "Want the detailed version?",
                "Why is my portfolio considered risky?",
            ],
        }

    # 3. GOLD_SGB / Gold / Diversification / Correlation / HHI
    if topic == "gold":
        allocs = (portfolio_ctx or {}).get("allocations") or []
        gold_alloc = next((a for a in allocs if a.get("symbol") == "GOLD_SGB"), None)
        gold_bullet = (
            f"• **GOLD_SGB ({gold_alloc.get('weight_pct')}%)**: {GOLD_SGB_ANSWER_LABEL}."
            if gold_alloc
            else f"• **GOLD_SGB Benchmark Note**: {GOLD_SGB_ANSWER_LABEL}."
        )
        bullets = [
            gold_bullet,
            f"• **Diversification & Concentration**: Score {div_score}/100, HHI {hhi}, Volatility: {vol}%, historical CAGR (past data): {cagr}%, Sharpe: {sharpe}.",
            *p_bullets[2:3],
        ]
        bg = [
            "• Spreading holdings across asset classes helps cushion drops when equities or crypto swing.",
            "• **One factor to evaluate is** cross-asset correlation; **you may want to consider** inspecting the Risk Analysis heatmap.",
        ]
        answer = _finish_short_or_detailed(
            "Diversification & Gold Benchmark Overview",
            bullets,
            background_bullets=bg,
            detailed=detailed,
            table_block=table_block,
        )
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "provider": "offline",
            "model": None,
            "educational_concepts": ["Diversification (HHI)", "Gold Benchmark", "Correlation"],
            "suggested_followups": [
                "Want the detailed version?",
                "Why is my portfolio considered risky?",
            ],
        }

    # 4. Why risky / Volatility
    if topic == "volatility":
        bullets = [
            f"• **Risk Profile ({risk_cat})**: Volatility: {vol}%, Max Drawdown {mdd}%, 1-Day VaR (95%) {var_95}%.",
            f"• **Return & Efficiency**: historical CAGR (past data): {cagr}%, Sharpe: {sharpe}, HHI {hhi}.",
            *p_bullets[2:3],
        ]
        bg = [
            "• Volatility reflects how wide past price swings have been, while concentration (HHI) shows if a few holdings drive risk.",
            "• **You may want to consider** adjusting weights in Portfolio Simulator to observe how VaR and Volatility react.",
        ]
        answer = _finish_short_or_detailed(
            "Understanding Your Portfolio Risk",
            bullets,
            background_bullets=bg,
            detailed=detailed,
            table_block=table_block,
        )
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "provider": "offline",
            "model": None,
            "educational_concepts": ["Annualized Volatility", "Value at Risk (VaR)", "Concentration (HHI)"],
            "suggested_followups": [
                "Want the detailed version?",
                "How does diversification reduce VaR and drawdown?",
            ],
        }

    # 5. Scenario comparison
    if topic == "scenario":
        p_a = (scenario_ctx or {}).get("portfolio_a") or {}
        p_b = (scenario_ctx or {}).get("portfolio_b") or {}
        m_a = p_a.get("metrics") or {}
        m_b = p_b.get("metrics") or {}
        bullets = []
        if m_a and m_b:
            bullets.append(
                f"• **{p_a.get('name', 'Portfolio A')}**: Volatility: {m_a.get('annualized_volatility')}%, Sharpe: {m_a.get('sharpe_ratio')}, historical CAGR (past data): {m_a.get('expected_cagr')}%."
            )
            bullets.append(
                f"• **{p_b.get('name', 'Portfolio B')}**: Volatility: {m_b.get('annualized_volatility')}%, Sharpe: {m_b.get('sharpe_ratio')}, historical CAGR (past data): {m_b.get('expected_cagr')}%."
            )
        bullets.extend(p_bullets[:2])
        bg = [
            "• **One factor to evaluate is** Sharpe Ratio alongside Max Drawdown rather than looking at historical CAGR (past data) alone.",
        ]
        answer = _finish_short_or_detailed(
            "Comparing Hypothetical Scenarios",
            bullets or ["• **You may want to consider** running two mixes in Scenario Comparison."],
            background_bullets=bg,
            detailed=detailed,
            table_block=table_block,
        )
        return {
            "answer": ensure_required_closing(answer),
            "mode": "offline",
            "provider": "offline",
            "model": None,
            "educational_concepts": ["Scenario Analysis", "Sharpe Ratio", "Drawdown Tradeoff"],
            "suggested_followups": [
                "Want the detailed version?",
                "Why does Sharpe ratio matter?",
            ],
        }

    # 6. General portfolio / asset response (only when portfolio/asset terms actually matched)
    bullets = list(p_bullets)
    if t_bullet and len(bullets) < 5:
        bullets.append(t_bullet)
    if not bullets:
        bullets = ["• No active portfolio metrics were supplied yet."]
    bg = [
        "• **One factor to evaluate is** how your holdings balance historical CAGR (past data) against Volatility and Max Drawdown.",
        "• **You may want to consider** testing small weight changes in Portfolio Simulator.",
    ]
    answer = _finish_short_or_detailed(
        "Your Active Portfolio & Educational Summary",
        bullets,
        background_bullets=bg,
        detailed=detailed,
        table_block=table_block,
    )
    return {
        "answer": ensure_required_closing(answer),
        "mode": "offline",
        "provider": "offline",
        "model": None,
        "educational_concepts": ["Portfolio Metrics", "Risk Management", "Educational Simulation"],
        "suggested_followups": [
            "Want the detailed version?",
            "Why is my portfolio considered risky?",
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
        "temperature": 0.2,
        "max_tokens": 2048,
    }
    if stream:
        payload["stream"] = True
    return payload


def _openrouter_headers(api_key: str) -> Dict[str, str]:
    return {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": "http://127.0.0.1:8000",
        "X-Title": "Assetra",
    }


def _describe_openrouter_http_failure(status_code: int) -> tuple[str, str]:
    if status_code == 401:
        return "401", "OpenRouter authentication failed (HTTP 401); Offline mode is active."
    if status_code == 403:
        return "403", "OpenRouter access forbidden (HTTP 403); Offline mode is active."
    if status_code == 429:
        return "429", "OpenRouter rate limit reached (HTTP 429); Offline mode is active."
    if status_code == 404:
        return "404", "Configured OpenRouter model unavailable (HTTP 404); Offline mode is active."
    return str(status_code), f"OpenRouter service unavailable (HTTP {status_code}); Offline mode is active."


def _build_mock_openrouter_text(
    question: str, portfolio_ctx: Optional[Dict[str, Any]] = None
) -> str:
    """Return deterministic fixed OpenRouter responses for automated tests without calling OpenRouter."""
    q = (question or "").lower()
    metrics = (portfolio_ctx or {}).get("metrics") or {}
    cagr = metrics.get("expected_cagr", 0)
    vol = metrics.get("annualized_volatility", 0)
    sharpe = metrics.get("sharpe_ratio", 0)
    name = (portfolio_ctx or {}).get("name") or "your active portfolio"

    if "gold_sgb" in q or "portfolio performance" in q:
        body = (
            f"• **{GOLD_SGB_ANSWER_LABEL}** tracks INR-translated gold benchmark movements in {name}.\n"
            f"• Active portfolio metrics: Historical CAGR (past data) is **{cagr}%**, annualized volatility is **{vol}%**, and Sharpe ratio is **{sharpe}**.\n"
            f"• Past backtest data shows how these assets moved historically and does not imply future returns.\n\n"
            f"General background (not from your portfolio)\n"
            f"• Gold allocations often behave differently from equities during market stress, which may help smooth overall portfolio swings.\n\n"
            f"Want the detailed version?"
        )
        return ensure_required_closing(body)

    if "crypto" in q or "why is that risky" in q:
        body = (
            f"• In **{name}**, annualized volatility is **{vol}%** with a Sharpe ratio of **{sharpe}** and historical CAGR (past data) of **{cagr}%**.\n"
            f"• Concentrated cryptocurrency exposure can substantially increase portfolio volatility and drawdown sensitivity.\n"
            f"• You may want to evaluate position sizing alongside uncorrelated defensive assets before altering allocations.\n\n"
            f"General background (not from your portfolio)\n"
            f"• Cryptocurrency markets trade continuously around the clock and historically experience sharper price swings than broad equity indices.\n\n"
            f"Want the detailed version?"
        )
        return ensure_required_closing(body)

    if "time roi" in q:
        body = (
            f"• **Time ROI** compares the monetary value generated by tracked hours against the active portfolio baseline.\n"
            f"• Tracking output per hour alongside portfolio volatility (**{vol}%**) helps connect skill productivity with compounding.\n"
            f"• One factor to evaluate is how shifting hours toward higher-value activities influences long-term savings capacity.\n\n"
            f"Want the detailed version?"
        )
        return ensure_required_closing(body)

    body = (
        f"• For **{name}**, diversification spreads exposure across holdings so single-asset swings have less impact on overall volatility (**{vol}%**).\n"
        f"• The Sharpe ratio (**{sharpe}**) measures historical return per unit of risk relative to historical CAGR (past data) of **{cagr}%**.\n"
        f"• Comparing diversification alongside drawdown behavior helps learners understand how risk-adjusted portfolio balance works over time.\n\n"
        f"General background (not from your portfolio)\n"
        f"• Combining asset classes whose prices do not always move in lockstep is a core educational principle of modern portfolio theory.\n\n"
        f"Want the detailed version?"
    )
    return ensure_required_closing(body)


async def answer_financial_query(
    question: str,
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    scenario_ctx: Optional[Dict[str, Any]] = None,
    asset_ctx: Optional[str] = None,
    time_roi_ctx: Optional[Dict[str, Any]] = None,
    history: Optional[List[Dict[str, str]]] = None,
    asset_catalog: Optional[Dict[str, Dict[str, Any]]] = None,
    mock_mode: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Generate a conversational response using OpenRouter via backend .env settings,
    or gracefully fall back to the offline rule-based engine without exposing raw errors.
    """
    if is_advisory_or_guarantee_request(question):
        return _build_refusal_response(question, portfolio_ctx)

    api_key = get_openrouter_api_key()
    model_name = get_openrouter_model()

    if mock_mode == "429":
        logger.warning("Mocked OpenRouter returned status 429; falling back to Offline mode.")
        return generate_intelligent_educational_response(
            question, portfolio_ctx, scenario_ctx, asset_ctx, time_roi_ctx, history, asset_catalog
        )

    if mock_mode == "mock":
        used_model = model_name or MOCK_OPENROUTER_MODEL
        return {
            "answer": _build_mock_openrouter_text(question, portfolio_ctx),
            "mode": "openrouter",
            "provider": "OpenRouter",
            "model": used_model,
            "educational_concepts": [
                "Portfolio Analytics",
                "Risk-Return Tradeoff",
                "Educational Tutor",
            ],
            "suggested_followups": [
                "Want the detailed version?",
                "Why is that risky for my current allocation?",
                "How does my Time ROI compare this week?",
            ],
        }

    if not api_key or not model_name:
        logger.info("OpenRouter not configured (missing key or model); using Offline mode.")
        return generate_intelligent_educational_response(
            question, portfolio_ctx, scenario_ctx, asset_ctx, time_roi_ctx, history, asset_catalog
        )

    grounding = build_grounding_context(
        portfolio_ctx,
        time_roi_ctx,
        scenario_ctx,
        asset_ctx,
        asset_catalog=asset_catalog,
        question=question,
    )
    payload = _build_openrouter_payload(question, grounding, model_name, history, stream=False)

    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                OPENROUTER_API_URL,
                headers=_openrouter_headers(api_key),
                json=payload,
            )
            if resp.status_code == 200:
                try:
                    data = resp.json()
                except Exception:
                    data = None
                if not isinstance(data, dict):
                    _record_openrouter_outcome(
                        False, "malformed", "OpenRouter returned malformed response; Offline mode is active."
                    )
                    logger.warning("OpenRouter returned malformed JSON payload; falling back to Offline mode.")
                elif data.get("error"):
                    err_obj = data.get("error") if isinstance(data.get("error"), dict) else {}
                    err_code = str(err_obj.get("code") or "upstream_error")
                    _record_openrouter_outcome(
                        False, err_code, f"OpenRouter returned error ({err_code}); Offline mode is active."
                    )
                    logger.warning("OpenRouter JSON payload contained error (%s); falling back to Offline mode.", err_code)
                else:
                    choices = data.get("choices")
                    first = choices[0] if isinstance(choices, list) and choices else None
                    msg_obj = first.get("message") if isinstance(first, dict) else None
                    raw_content = msg_obj.get("content") if isinstance(msg_obj, dict) else None
                    text = raw_content.strip() if isinstance(raw_content, str) else ""
                    if text:
                        used_model = str(data.get("model") or model_name).strip() or model_name
                        _record_openrouter_outcome(True)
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
                                "Want the detailed version?",
                                "Why is that risky for my current allocation?",
                                "How does my Time ROI compare this week?",
                            ],
                        }
                    _record_openrouter_outcome(
                        False, "empty", "OpenRouter returned empty text; Offline mode is active."
                    )
                    logger.warning("OpenRouter returned empty response; falling back to Offline mode.")
            else:
                code_str, reason = _describe_openrouter_http_failure(resp.status_code)
                _record_openrouter_outcome(False, code_str, reason)
                logger.warning(
                    "OpenRouter API unavailable (status %s); falling back to Offline mode.",
                    resp.status_code,
                )
    except httpx.TimeoutException:
        _record_openrouter_outcome(False, "timeout", "OpenRouter request timed out; Offline mode is active.")
        logger.warning("OpenRouter request timed out; falling back to Offline mode.")
    except httpx.RequestError as exc:
        _record_openrouter_outcome(False, "network", "OpenRouter network connection failed; Offline mode is active.")
        logger.warning(
            "OpenRouter network error (%s); falling back to Offline mode.",
            type(exc).__name__,
        )
    except Exception as exc:
        _record_openrouter_outcome(False, "malformed", "OpenRouter response could not be read; Offline mode is active.")
        logger.warning(
            "OpenRouter request failed (%s); falling back to Offline mode.",
            type(exc).__name__,
        )

    return generate_intelligent_educational_response(
        question, portfolio_ctx, scenario_ctx, asset_ctx, time_roi_ctx, history, asset_catalog
    )


async def stream_financial_query(
    question: str,
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    scenario_ctx: Optional[Dict[str, Any]] = None,
    asset_ctx: Optional[str] = None,
    time_roi_ctx: Optional[Dict[str, Any]] = None,
    history: Optional[List[Dict[str, str]]] = None,
    asset_catalog: Optional[Dict[str, Dict[str, Any]]] = None,
    mock_mode: Optional[str] = None,
) -> AsyncGenerator[Dict[str, Any], None]:
    """
    Async generator yielding streaming word/token events:
    - {'type': 'meta', 'mode': 'openrouter'|'offline', 'provider': ..., 'model': ..., 'concepts': [...], 'followups': [...]}
    - {'type': 'chunk', 'text': '...'}
    - {'type': 'done', 'mode': ..., 'provider': ..., 'model': ..., 'answer': ..., 'concepts': [...], 'followups': [...]}
    """
    if is_advisory_or_guarantee_request(question):
        res = _build_refusal_response(question, portfolio_ctx)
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
        "Want the detailed version?",
        "Why is that risky for my current allocation?",
        "Summarize my Time ROI metrics.",
    ]

    if mock_mode == "mock":
        used_model = model_name or MOCK_OPENROUTER_MODEL
        mock_answer = _build_mock_openrouter_text(question, portfolio_ctx)
        yield {
            "type": "meta",
            "mode": "openrouter",
            "provider": "OpenRouter",
            "model": used_model,
            "concepts": concepts,
            "followups": followups,
        }
        for token in re.findall(r"\S+\s*", mock_answer):
            yield {"type": "chunk", "text": token}
            await asyncio.sleep(0.015)
        yield {
            "type": "done",
            "mode": "openrouter",
            "provider": "OpenRouter",
            "model": used_model,
            "answer": mock_answer,
            "concepts": concepts,
            "followups": followups,
        }
        return

    if mock_mode == "429":
        logger.warning("Mocked OpenRouter stream returned status 429; using Offline fallback.")
    elif api_key and model_name:
        grounding = build_grounding_context(
            portfolio_ctx,
            time_roi_ctx,
            scenario_ctx,
            asset_ctx,
            asset_catalog=asset_catalog,
            question=question,
        )
        payload = _build_openrouter_payload(question, grounding, model_name, history, stream=True)
        accumulated = ""
        meta_sent = False
        used_model = model_name
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(25.0, read=60.0)) as client:
                async with client.stream(
                    "POST",
                    OPENROUTER_API_URL,
                    headers=_openrouter_headers(api_key),
                    json=payload,
                ) as resp:
                    if resp.status_code == 200:
                        stream_err_code: Optional[str] = None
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
                            if not isinstance(event_obj, dict):
                                continue
                            if event_obj.get("error"):
                                err_obj = event_obj.get("error") if isinstance(event_obj.get("error"), dict) else {}
                                stream_err_code = str(err_obj.get("code") or "upstream_error")
                                logger.warning("OpenRouter SSE returned error event (%s); using Offline fallback.", stream_err_code)
                                break
                            if event_obj.get("model"):
                                used_model = str(event_obj["model"]).strip() or used_model
                            choices = event_obj.get("choices")
                            first = choices[0] if isinstance(choices, list) and choices else None
                            delta = first.get("delta") if isinstance(first, dict) else None
                            piece = delta.get("content") if isinstance(delta, dict) else None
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
                                yield {"type": "chunk", "text": piece}
                        if accumulated.strip():
                            _record_openrouter_outcome(True)
                            final_text = ensure_required_closing(accumulated)
                            if len(final_text) > len(accumulated.strip()):
                                extra = final_text[len(accumulated.strip()):]
                                for token in re.findall(r"\s*\S+\s*", extra) or [extra]:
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
                        if stream_err_code:
                            _record_openrouter_outcome(
                                False, stream_err_code, f"OpenRouter returned error ({stream_err_code}); Offline mode is active."
                            )
                        else:
                            _record_openrouter_outcome(
                                False, "empty", "OpenRouter stream produced empty text; Offline mode is active."
                            )
                        logger.warning("OpenRouter stream produced empty text; using Offline fallback.")
                    else:
                        code_str, reason = _describe_openrouter_http_failure(resp.status_code)
                        _record_openrouter_outcome(False, code_str, reason)
                        logger.warning(
                            "OpenRouter stream returned status %s; using Offline fallback.",
                            resp.status_code,
                        )
        except asyncio.CancelledError:
            raise
        except httpx.TimeoutException:
            _record_openrouter_outcome(False, "timeout", "OpenRouter stream timed out; Offline mode is active.")
            logger.warning("OpenRouter stream timed out; using Offline fallback.")
        except httpx.RequestError as exc:
            _record_openrouter_outcome(False, "network", "OpenRouter network connection failed; Offline mode is active.")
            logger.warning(
                "OpenRouter stream network failure (%s); using Offline fallback.",
                type(exc).__name__,
            )
        except Exception as exc:
            _record_openrouter_outcome(False, "malformed", "OpenRouter stream failed; Offline mode is active.")
            logger.warning(
                "OpenRouter stream failed (%s); using Offline fallback.",
                type(exc).__name__,
            )
            if meta_sent and accumulated.strip():
                _record_openrouter_outcome(True)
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
    fallback = generate_intelligent_educational_response(
        question, portfolio_ctx, scenario_ctx, asset_ctx, time_roi_ctx, history, asset_catalog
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
