import os
import json
import logging
from typing import Dict, Any, List, Optional
import httpx

logger = logging.getLogger(__name__)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")

SYSTEM_INSTRUCTION = """
You are ASSETRA AI, an expert educational financial analysis assistant.
Your mission is to help students, retail investors, and curious learners understand portfolio theory, risk metrics, asset classes, and investment simulations.

CRITICAL EDUCATIONAL RULES:
1. STRICTLY EDUCATIONAL: You are NOT a licensed financial advisor. Never give specific investment recommendations (e.g., do not say 'You should buy X' or 'Sell Y'). Instead, say 'Investors often consider...', 'Historically, balanced portfolios tend to...', 'The trade-off here is...'.
2. NEVER GUARANTEE RETURNS: Market movements cannot be predicted with certainty. Explicitly state that past performance does not guarantee future results.
3. GROUNDED IN CALCULATED DATA: If portfolio or asset metrics are provided in the context, refer to the exact calculated numbers (e.g., CAGR, volatility, Sharpe ratio, max drawdown, concentration HHI). Do not invent numerical values.
4. BEGINNER FRIENDLY: Explain complex concepts (e.g., Sharpe ratio, standard deviation, Value at Risk, correlation) using intuitive analogies (e.g., shock absorbers, rollercoaster dips, eggs in different baskets).
5. STRUCTURED FORMAT: Use bullet points, bold key terms, and concise paragraphs for readability.
"""

def generate_intelligent_educational_response(
    question: str,
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    scenario_ctx: Optional[Dict[str, Any]] = None,
    asset_ctx: Optional[str] = None
) -> Dict[str, Any]:
    """
    Intelligent rule-based educational financial reasoning engine that executes
    when no LLM API key is configured or as an instant offline fallback.
    Uses calculated metrics from quant_engine to provide personalized explanations.
    """
    q_lower = question.lower()
    educational_concepts = []
    followups = [
        "How does adding gold reduce overall portfolio volatility?",
        "What is the difference between standard deviation and maximum drawdown?",
        "How can I test a 60/40 equity-debt virtual portfolio in Assetra?"
    ]

    # Context variables
    p_metrics = portfolio_ctx.get("metrics", {}) if portfolio_ctx else {}
    cagr = p_metrics.get("expected_cagr")
    vol = p_metrics.get("annualized_volatility")
    sharpe = p_metrics.get("sharpe_ratio")
    mdd = p_metrics.get("max_drawdown")
    div_score = p_metrics.get("diversification_score")
    risk_cat = p_metrics.get("risk_category", "Balanced")

    # 1. Volatility explanation
    if "volatility" in q_lower:
        educational_concepts = ["Annualized Standard Deviation", "Market Fluctuations", "Risk-Return Tradeoff"]
        context_sentence = ""
        if vol is not None:
            context_sentence = f"\n\nIn your current simulated portfolio, the **annualized volatility is {vol}%**. "
            if vol > 25:
                context_sentence += "This is considered quite high, meaning you should expect significant swings in value over short time horizons."
            elif vol < 12:
                context_sentence += "This is relatively low and defensive, indicating more stable, predictable value progression."
            else:
                context_sentence += "This represents a moderate, balanced level of fluctuation typical of multi-asset allocations."

        answer = (
            "### Understanding Volatility: The Financial Rollercoaster\n\n"
            "**Volatility** measures how rapidly and unpredictably the price of an asset or portfolio moves up and down over time. "
            "In quantitative finance, it is expressed as the **annualized standard deviation** of daily price returns.\n\n"
            "**Key Points for Learners:**\n"
            "• **Upside vs. Downside**: High volatility means big gains on good days, but equally severe drops during market corrections.\n"
            "• **Asset Comparisons**: Fixed-income and gold generally experience lower volatility (6%–14%), while large-cap equities average 14%–20%, and cryptocurrencies can exceed 60%–90%.\n"
            "• **Investor Horizon**: High volatility is most dangerous for investors who might need their money quickly. Long-term investors can often ride out short-term fluctuations."
            + context_sentence +
            "\n\n*Remember: Volatility is not necessarily bad—without volatility, there would be no risk premium or growth potential!*"
        )
        return {
            "answer": answer,
            "educational_concepts": educational_concepts,
            "suggested_followups": [
                "What is a good Sharpe ratio for my portfolio's volatility level?",
                "How does asset correlation reduce total portfolio volatility?",
                "What does Value at Risk (VaR) tell me that volatility doesn't?"
            ]
        }

    # 2. Diversification explanation
    elif "diversif" in q_lower or "concentrat" in q_lower or "eggs" in q_lower:
        educational_concepts = ["Modern Portfolio Theory", "Asset Correlation", "Concentration Risk (HHI)"]
        context_sentence = ""
        if div_score is not None:
            context_sentence = f"\n\nYour simulated portfolio has a **Diversification Score of {div_score}/100**. "
            if div_score < 40:
                context_sentence += "Your capital is heavily concentrated in just one or two assets. If those assets stumble, the entire portfolio will suffer."
            elif div_score > 75:
                context_sentence += "You have achieved strong cross-asset diversification, which effectively blunts individual asset shocks."
            else:
                context_sentence += "This is a balanced spread, though you might explore adding uncorrelated assets like Gold or Mutual Funds."

        answer = (
            "### Portfolio Diversification: The Only 'Free Lunch' in Finance\n\n"
            "Diversification is an investment strategy where you distribute capital across different assets, sectors, and asset classes "
            "(such as equities, gold, sovereign bonds, and currencies) rather than betting on a single security.\n\n"
            "**Why Diversification Works:**\n"
            "• **Uncorrelated Movements**: When equities drop during economic slowdowns, safe-haven assets like Gold or US Dollar cash reserves often hold steady or rise.\n"
            "• **Eliminates Unsystematic Risk**: Company-specific failures (bad management, earnings miss) are cushioned by gains elsewhere.\n"
            "• **The Herfindahl-Hirschman Index (HHI)**: Assetra calculates concentration mathematically. The more balanced your weights, the lower the HHI and the safer your distribution."
            + context_sentence +
            "\n\n*Guiding rule: Diversification does not prevent losses in a synchronized global crash, but it prevents one bad investment from wiping out your wealth.*"
        )
        return {
            "answer": answer,
            "educational_concepts": educational_concepts,
            "suggested_followups": [
                "What is the correlation between Gold and Nifty 50 stocks?",
                "How many assets are ideal for a virtual portfolio?",
                "Compare a 2-asset portfolio vs a 5-asset portfolio in Scenario Comparison."
            ]
        }

    # 3. Why is my portfolio considered risky?
    elif "why" in q_lower and ("risk" in q_lower or "volatile" in q_lower):
        educational_concepts = ["Risk Breakdown", "Concentration Risk", "Drawdown Exposure"]
        risk_details = []
        if vol is not None:
            risk_details.append(f"• **Annualized Volatility**: {vol}% (benchmark threshold: >20% is elevated)")
        if mdd is not None:
            risk_details.append(f"• **Maximum Historical Drawdown**: {mdd}% (reflects potential peak-to-trough drop)")
        if sharpe is not None:
            risk_details.append(f"• **Sharpe Ratio**: {sharpe} (risk-adjusted return efficiency)")
        if div_score is not None:
            risk_details.append(f"• **Diversification Score**: {div_score} / 100")

        metrics_text = "\n".join(risk_details) if risk_details else "• Analysis based on simulated weights and historical asset volatility."

        answer = (
            f"### Why Your Portfolio is Evaluated as '{risk_cat}'\n\n"
            "In Assetra's quantitative engine, risk is assessed by combining three fundamental pillars:\n\n"
            "1. **Asset Volatility Profile**: Holding assets with high standard deviations (like speculative tech stocks or cryptocurrencies) naturally drives up total risk.\n"
            "2. **Concentration Risk**: If a large chunk (e.g. >40%) of your capital is parked in a single asset, your portfolio lacks shock absorption.\n"
            "3. **Downside Drawdown History**: Historical drawdowns illustrate how painful market crashes were for these specific assets in past cycles.\n\n"
            f"**Your Current Quantitative Indicators:**\n{metrics_text}\n\n"
            "**How to Lower the Risk Score:**\n"
            "• Rebalance allocation to include lower-volatility anchors like **Gold** or broad-market **Index Mutual Funds**.\n"
            "• Cap any single asset's weight to 20%–25% to lower concentration.\n"
            "• Review the **Risk Analysis** page to inspect the correlation heatmap between your assets."
        )
        return {
            "answer": answer,
            "educational_concepts": educational_concepts,
            "suggested_followups": [
                "How would adding 15% Gold impact my portfolio's Sharpe ratio?",
                "Explain the 95% Value at Risk (VaR) metric.",
                "How can I rebalance my portfolio simulator to reach Moderate risk?"
            ]
        }

    # 4. Cryptocurrency risks
    elif "crypto" in q_lower or "bitcoin" in q_lower or "btc" in q_lower:
        educational_concepts = ["High Volatility", "Asymmetric Returns", "Drawdown Severity"]
        answer = (
            "### The Educational Risk Profile of Cryptocurrencies\n\n"
            "Cryptocurrencies (such as Bitcoin and Ethereum) are considered **Very High Risk / Speculative** assets in financial analysis.\n\n"
            "**Key Analytical Considerations:**\n"
            "• **Extreme Volatility**: Crypto assets routinely exhibit annualized volatility of 50% to 90%—nearly 3x to 5x that of diversified equity indices.\n"
            "• **Severe Drawdowns**: Historically, crypto assets have experienced drawdowns exceeding -70% to -85% during bear cycles ('crypto winters').\n"
            "• **Valuation Complexity**: Unlike stocks (which have cash flows, earnings, and book value) or bonds (which pay coupons), crypto valuations are largely driven by liquidity, network adoption, and market sentiment.\n"
            "• **Portfolio Role**: Many quantitative simulations show that keeping crypto allocations strictly limited (e.g., 2% to 5%) can provide asymmetric upside without destabilizing the whole portfolio if the asset drops drastically."
        )
        return {
            "answer": answer,
            "educational_concepts": educational_concepts,
            "suggested_followups": [
                "What happens when crypto allocation goes from 5% to 30%?",
                "How does Bitcoin correlate with traditional stock markets?",
                "Simulate a 5% vs 25% crypto allocation in Scenario Comparison."
            ]
        }

    # 5. Comparing scenario portfolios
    elif scenario_ctx or "compare" in q_lower or "scenario" in q_lower:
        educational_concepts = ["Scenario Backtesting", "Risk vs. Return", "Sharpe Ratio Comparison"]
        p_a = scenario_ctx.get("portfolio_a", {}) if scenario_ctx else {}
        p_b = scenario_ctx.get("portfolio_b", {}) if scenario_ctx else {}
        m_a = p_a.get("metrics", {})
        m_b = p_b.get("metrics", {})

        answer = (
            "### Scenario Comparison: Evaluating Hypothetical Portfolios\n\n"
            "When comparing two portfolio allocations in financial simulations, never judge them on projected return alone. "
            "Always analyze the **risk-adjusted performance**:\n\n"
            "• **Return (CAGR)**: Did the higher-returning strategy achieve its gains smoothly, or did it require enduring gut-wrenching drops?\n"
            "• **Volatility & Max Drawdown**: Look at the maximum drawdown. If Strategy B has a -35% drawdown while Strategy A only dipped -14%, would you realistically hold through that drop?\n"
            "• **Sharpe Ratio**: The strategy with the higher Sharpe ratio delivers more units of return per unit of volatility taken.\n"
            "• **Asset Allocation Mix**: Notice how adding non-correlated assets (like Gold alongside Equities) flattens drawdown curves during simulated bear markets."
        )
        if m_a and m_b:
            answer += (
                f"\n\n**Quick Metric Summary:**\n"
                f"• **{p_a.get('name', 'Portfolio A')}**: Expected CAGR: {m_a.get('expected_cagr', 0)}% | Volatility: {m_a.get('annualized_volatility', 0)}% | Sharpe: {m_a.get('sharpe_ratio', 0)}\n"
                f"• **{p_b.get('name', 'Portfolio B')}**: Expected CAGR: {m_b.get('expected_cagr', 0)}% | Volatility: {m_b.get('annualized_volatility', 0)}% | Sharpe: {m_b.get('sharpe_ratio', 0)}"
            )

        return {
            "answer": answer,
            "educational_concepts": educational_concepts,
            "suggested_followups": [
                "Which portfolio had the lower maximum drawdown?",
                "How does the Sharpe ratio identify the more efficient strategy?",
                "What changes would make Portfolio B more balanced?"
            ]
        }

    # 6. Default general financial education response
    else:
        educational_concepts = ["Portfolio Construction", "Risk Management", "Asset Allocation"]
        portfolio_info = ""
        if cagr is not None and vol is not None:
            portfolio_info = f"\n\n*Referencing your current simulation: CAGR = {cagr}%, Volatility = {vol}%, Sharpe Ratio = {sharpe}, Risk Level = {risk_cat}.*"

        answer = (
            f"### Educational Analysis for: \"{question}\"\n\n"
            "In modern portfolio management, every decision involves a trade-off between **expected return** and **downside risk**.\n\n"
            "**Core Concepts to Keep in Mind:**\n"
            "• **Asset Classes**: Stocks provide long-term wealth compounding; Gold acts as a monetary store of value and inflation hedge; Mutual funds offer diversified sector or index baskets; Forex accounts for currency hedging; and Crypto represents high-beta speculative growth.\n"
            "• **The Sharpe Ratio**: This metric answers the question: *'Is the extra return worth the extra volatility?'* A Sharpe ratio above 1.0 is generally considered good, while below 0.5 suggests you are taking significant volatility for modest gains.\n"
            "• **Value at Risk (VaR 95%)**: Represents the expected threshold loss that won't be exceeded 95% of the time over a chosen time horizon.\n"
            "• **Virtual Simulation Advantage**: By testing hypothetical allocations in Assetra, you can observe drawdowns and correlation effects before making any real-world decisions."
            + portfolio_info
        )
        return {
            "answer": answer,
            "educational_concepts": educational_concepts,
            "suggested_followups": followups
        }


async def answer_financial_query(
    question: str,
    portfolio_ctx: Optional[Dict[str, Any]] = None,
    scenario_ctx: Optional[Dict[str, Any]] = None,
    asset_ctx: Optional[str] = None
) -> Dict[str, Any]:
    """
    Main entry point: Attempts Gemini API call if key is present;
    otherwise falls back smoothly to the intelligent rule-based educational engine.
    """
    api_key = os.getenv("GEMINI_API_KEY", "") or GEMINI_API_KEY
    if not api_key:
        logger.info("No GEMINI_API_KEY provided. Utilizing Assetra Intelligent Educational Engine.")
        return generate_intelligent_educational_response(question, portfolio_ctx, scenario_ctx, asset_ctx)

    try:
        # Build prompt with quantitative context
        context_str = ""
        if portfolio_ctx:
            context_str += f"\n[User Portfolio Data (Calculated via NumPy/Pandas)]:\n{json.dumps(portfolio_ctx, indent=2)}"
        if scenario_ctx:
            context_str += f"\n[Scenario Comparison Data]:\n{json.dumps(scenario_ctx, indent=2)}"
        if asset_ctx:
            context_str += f"\n[Selected Asset]: {asset_ctx}"

        user_content = f"{context_str}\n\n[User Question]:\n{question}"

        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
        payload = {
            "system_instruction": {"parts": [{"text": SYSTEM_INSTRUCTION}]},
            "contents": [{"parts": [{"text": user_content}]}],
            "generationConfig": {
                "temperature": 0.4,
                "maxOutputTokens": 1000,
            }
        }

        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code == 200:
                data = resp.json()
                text = data["candidates"][0]["content"]["parts"][0]["text"]
                return {
                    "answer": text,
                    "educational_concepts": ["Modern Portfolio Theory", "Risk-Return Tradeoff", "Educational Simulation"],
                    "suggested_followups": [
                        "How can I optimize this portfolio's Sharpe ratio?",
                        "What is the impact of adding 15% gold?",
                        "Explain the difference between CAGR and simple average return."
                    ]
                }
            else:
                logger.warning(f"Gemini API returned status {resp.status_code}: {resp.text}")
                return generate_intelligent_educational_response(question, portfolio_ctx, scenario_ctx, asset_ctx)
    except Exception as e:
        logger.error(f"Error calling Gemini API: {e}. Falling back to internal engine.")
        return generate_intelligent_educational_response(question, portfolio_ctx, scenario_ctx, asset_ctx)
