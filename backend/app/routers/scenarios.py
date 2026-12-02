from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import Dict
from ..database import get_db
from ..models import Asset
from ..schemas import (
    ScenarioCompareRequest,
    ScenarioCompareResponse,
    ScenarioCompareMetricDiff,
    PortfolioSimulationResponse,
    PortfolioItemDetail,
    PortfolioMetrics,
    BacktestPoint
)
from ..services.quant_engine import compute_portfolio_simulation, compute_units_and_residual
from .risk import get_asset_prices_data
from .simulations import _price_in_base, _get_usdinr_spot

router = APIRouter(prefix="/api/scenarios", tags=["Scenario Analysis"])


def run_hypothetical_portfolio_sim(
    items_list: list,
    initial_amount: float,
    name: str,
    db: Session,
    base_currency: str = "INR"
) -> PortfolioSimulationResponse:
    symbols = [it.symbol.upper() for it in items_list]
    weights_dict = {it.symbol.upper(): float(it.weight_pct) for it in items_list}

    db_assets = {a.symbol: a for a in db.query(Asset).filter(Asset.symbol.in_(symbols)).all()}
    for s in symbols:
        if s not in db_assets:
            raise HTTPException(status_code=404, detail=f"Asset symbol {s} is not found.")

    allow_frac_map = {s: db_assets[s].allow_fractional for s in symbols}
    usdinr_spot = _get_usdinr_spot(db)
    dates, mat, ann_days = get_asset_prices_data(symbols, db, base_currency=base_currency)
    sim_res = compute_portfolio_simulation(
        dates=dates,
        symbols=symbols,
        prices_matrix=mat,
        weights_dict=weights_dict,
        initial_amount=initial_amount,
        annualization_days=ann_days,
        allow_fractional_map=allow_frac_map
    )
    m = sim_res["metrics"]
    per_asset_pnl = sim_res.get("per_asset_pnl", {})

    allocations = []
    category_totals: Dict[str, float] = {}
    has_synthetic = False
    for it in items_list:
        asset = db_assets[it.symbol.upper()]
        cat = asset.category
        category_totals[cat] = category_totals.get(cat, 0.0) + it.weight_pct
        allocated_amt = (it.weight_pct / 100.0) * initial_amount
        price_base = _price_in_base(asset, base_currency, usdinr_spot)
        ur = compute_units_and_residual(allocated_amt, price_base, allow_fractional=asset.allow_fractional)
        ds = asset.data_source or "synthetic"
        if ds != "real":
            has_synthetic = True
        pnl_info = per_asset_pnl.get(asset.symbol, {})

        allocations.append(PortfolioItemDetail(
            symbol=asset.symbol,
            name=asset.name,
            category=cat,
            weight_pct=it.weight_pct,
            allocated_amount=round(allocated_amt, 2),
            native_price=asset.current_price,
            native_currency=asset.currency,
            fx_rate_to_inr=usdinr_spot if asset.currency == "USD" else 1.0,
            price_in_base=round(price_base, 4),
            unit_label=asset.unit_label,
            allow_fractional=asset.allow_fractional,
            price_label=asset.price_label,
            units=round(ur["units"], 6) if asset.allow_fractional or ur["units"] < 1 else int(ur["units"]),
            cash_residual=ur["cash_residual"],
            simulated_current_value=pnl_info.get("simulated_current_value", allocated_amt),
            profit_loss_amount=pnl_info.get("profit_loss_amount", 0.0),
            profit_loss_pct=pnl_info.get("profit_loss_pct", 0.0),
            data_source=ds,
            risk_level=asset.risk_level
        ))

    backtest_series = [
        BacktestPoint(
            date=pt["date"],
            portfolio_value=pt["portfolio_value"],
            benchmark_value=pt["benchmark_value"]
        )
        for pt in sim_res["backtest_series"]
    ]

    metrics = PortfolioMetrics(
        expected_cagr=m["expected_cagr"],
        annualized_volatility=m["annualized_volatility"],
        sharpe_ratio=m["sharpe_ratio"],
        max_drawdown=m["max_drawdown"],
        var_95=m["var_95"],
        diversification_score=m["diversification_score"],
        risk_category=m["risk_category"],
        total_value=m["total_value"],
        total_pnl_amount=m["total_pnl_amount"],
        total_pnl_pct=m["total_pnl_pct"],
        herfindahl_index=m["herfindahl_index"]
    )

    return PortfolioSimulationResponse(
        name=name,
        initial_amount=initial_amount,
        currency=base_currency,
        metrics=metrics,
        allocations=allocations,
        category_breakdown=category_totals,
        backtest_series=backtest_series,
        has_synthetic_data=has_synthetic
    )


@router.post("/compare", response_model=ScenarioCompareResponse)
def compare_scenarios(payload: ScenarioCompareRequest, db: Session = Depends(get_db)):
    w_a = sum(it.weight_pct for it in payload.portfolio_a_items)
    w_b = sum(it.weight_pct for it in payload.portfolio_b_items)
    if abs(w_a - 100.0) > 0.5:
        raise HTTPException(status_code=400, detail=f"Portfolio A weights must total 100% (currently {w_a:.1f}%).")
    if abs(w_b - 100.0) > 0.5:
        raise HTTPException(status_code=400, detail=f"Portfolio B weights must total 100% (currently {w_b:.1f}%).")

    sim_a = run_hypothetical_portfolio_sim(
        payload.portfolio_a_items,
        payload.portfolio_a_amount,
        payload.portfolio_a_name,
        db
    )
    sim_b = run_hypothetical_portfolio_sim(
        payload.portfolio_b_items,
        payload.portfolio_b_amount,
        payload.portfolio_b_name,
        db
    )

    m_a = sim_a.metrics
    m_b = sim_b.metrics

    metric_comparisons = [
        ScenarioCompareMetricDiff(
            metric="expected_cagr",
            label="Compound Annual Growth (CAGR %)",
            portfolio_a_value=m_a.expected_cagr,
            portfolio_b_value=m_b.expected_cagr,
            difference=round(m_b.expected_cagr - m_a.expected_cagr, 2),
            better_portfolio=payload.portfolio_b_name if m_b.expected_cagr > m_a.expected_cagr else payload.portfolio_a_name,
            explanation=f"A difference of {abs(m_b.expected_cagr - m_a.expected_cagr):.2f}% in annualized compounding return."
        ),
        ScenarioCompareMetricDiff(
            metric="annualized_volatility",
            label="Annualized Volatility (Risk %)",
            portfolio_a_value=m_a.annualized_volatility,
            portfolio_b_value=m_b.annualized_volatility,
            difference=round(m_b.annualized_volatility - m_a.annualized_volatility, 2),
            better_portfolio=payload.portfolio_a_name if m_a.annualized_volatility < m_b.annualized_volatility else payload.portfolio_b_name,
            explanation="Lower volatility represents smoother capital progression with smaller daily swings."
        ),
        ScenarioCompareMetricDiff(
            metric="sharpe_ratio",
            label="Sharpe Ratio (Efficiency)",
            portfolio_a_value=m_a.sharpe_ratio,
            portfolio_b_value=m_b.sharpe_ratio,
            difference=round(m_b.sharpe_ratio - m_a.sharpe_ratio, 2),
            better_portfolio=payload.portfolio_b_name if m_b.sharpe_ratio > m_a.sharpe_ratio else payload.portfolio_a_name,
            explanation="Excess return earned per unit of risk. Higher indicates superior risk-adjusted efficiency."
        ),
        ScenarioCompareMetricDiff(
            metric="max_drawdown",
            label="Maximum Drawdown (%)",
            portfolio_a_value=m_a.max_drawdown,
            portfolio_b_value=m_b.max_drawdown,
            difference=round(m_b.max_drawdown - m_a.max_drawdown, 2),
            better_portfolio=payload.portfolio_a_name if m_a.max_drawdown > m_b.max_drawdown else payload.portfolio_b_name,
            explanation="Closer to 0% means shallower peak-to-trough losses during simulated downturns."
        ),
        ScenarioCompareMetricDiff(
            metric="diversification_score",
            label="Diversification Score (0-100)",
            portfolio_a_value=m_a.diversification_score,
            portfolio_b_value=m_b.diversification_score,
            difference=round(m_b.diversification_score - m_a.diversification_score, 1),
            better_portfolio=payload.portfolio_a_name if m_a.diversification_score > m_b.diversification_score else payload.portfolio_b_name,
            explanation="Higher score indicates broader balance across non-correlated asset classes."
        )
    ]

    date_map = {}
    for pt in sim_a.backtest_series:
        date_map[pt.date] = {"date": pt.date, "portfolio_a": pt.portfolio_value}
    for pt in sim_b.backtest_series:
        if pt.date in date_map:
            date_map[pt.date]["portfolio_b"] = pt.portfolio_value
        else:
            date_map[pt.date] = {"date": pt.date, "portfolio_b": pt.portfolio_value}

    sorted_dates = sorted(date_map.keys())
    performance_overlay = [date_map[d] for d in sorted_dates if "portfolio_a" in date_map[d] and "portfolio_b" in date_map[d]]

    higher_cagr_p = payload.portfolio_a_name if m_a.expected_cagr > m_b.expected_cagr else payload.portfolio_b_name
    safer_p = payload.portfolio_a_name if m_a.annualized_volatility < m_b.annualized_volatility else payload.portfolio_b_name
    more_efficient_p = payload.portfolio_a_name if m_a.sharpe_ratio > m_b.sharpe_ratio else payload.portfolio_b_name

    comparative_analysis = (
        f"**{payload.portfolio_a_name}** ({m_a.risk_category}) delivers {m_a.expected_cagr}% CAGR (Net P&L: ₹{m_a.total_pnl_amount:,.2f}) with {m_a.annualized_volatility}% volatility, "
        f"while **{payload.portfolio_b_name}** ({m_b.risk_category}) achieves {m_b.expected_cagr}% CAGR (Net P&L: ₹{m_b.total_pnl_amount:,.2f}) with {m_b.annualized_volatility}% volatility. "
        f"Overall, **{higher_cagr_p}** generated higher gross return, while **{safer_p}** offered stronger capital preservation. "
        f"On a risk-adjusted basis, **{more_efficient_p}** achieved the higher Sharpe Ratio ({max(m_a.sharpe_ratio, m_b.sharpe_ratio)} vs {min(m_a.sharpe_ratio, m_b.sharpe_ratio)})."
    )

    takeaways = [
        "Cross-Asset Diversification: Blending Indian Stocks, US Stocks, Gold, Mutual Funds, Forex, and Crypto spreads macro and currency exposure.",
        "Volatility Cushioning: Gold and Forex pairs typically show low correlation to equities and crypto, reducing drawdowns.",
        "Sharpe Ratio Trade-off: Higher nominal returns from high-beta assets (like NVDA or BTC) often come with much deeper drawdowns.",
        "Educational Caveat: Historical simulations never guarantee future returns."
    ]

    return ScenarioCompareResponse(
        title=payload.title,
        portfolio_a=sim_a,
        portfolio_b=sim_b,
        metric_comparisons=metric_comparisons,
        performance_overlay=performance_overlay,
        comparative_analysis=comparative_analysis,
        educational_takeaways=takeaways
    )


@router.get("/presets")
def get_scenario_presets():
    return [
        {
            "id": "global_6asset_vs_growth",
            "title": "6-Asset All-Weather vs US Tech & Crypto Growth",
            "description": "Compare a diversified basket spanning all 6 asset classes against a concentrated US Tech + Crypto allocation.",
            "portfolio_a": {
                "name": "Strategy A: 6-Asset Balanced",
                "amount": 100000.0,
                "items": [
                    {"symbol": "RELIANCE", "weight_pct": 20.0},
                    {"symbol": "AAPL", "weight_pct": 20.0},
                    {"symbol": "NIFTY50_INDEX", "weight_pct": 20.0},
                    {"symbol": "GOLD_SGB", "weight_pct": 20.0},
                    {"symbol": "USDINR", "weight_pct": 10.0},
                    {"symbol": "BTC", "weight_pct": 10.0}
                ]
            },
            "portfolio_b": {
                "name": "Strategy B: US Tech & Crypto Growth",
                "amount": 100000.0,
                "items": [
                    {"symbol": "NVDA", "weight_pct": 35.0},
                    {"symbol": "MSFT", "weight_pct": 25.0},
                    {"symbol": "BTC", "weight_pct": 25.0},
                    {"symbol": "ETH", "weight_pct": 15.0}
                ]
            }
        },
        {
            "id": "gold_forex_hedge",
            "title": "Indian Equities vs Equities + Gold & USD Hedge",
            "description": "Observe how adding 25% Gold and 15% USD/INR Forex dampens equity volatility and drawdowns.",
            "portfolio_a": {
                "name": "Strategy A: 100% Indian Equities & MF",
                "amount": 100000.0,
                "items": [
                    {"symbol": "RELIANCE", "weight_pct": 35.0},
                    {"symbol": "INFY", "weight_pct": 35.0},
                    {"symbol": "HDFC_MIDCAP", "weight_pct": 30.0}
                ]
            },
            "portfolio_b": {
                "name": "Strategy B: Indian Equity + Gold + Forex",
                "amount": 100000.0,
                "items": [
                    {"symbol": "RELIANCE", "weight_pct": 30.0},
                    {"symbol": "NIFTY50_INDEX", "weight_pct": 30.0},
                    {"symbol": "GOLD_SGB", "weight_pct": 25.0},
                    {"symbol": "USDINR", "weight_pct": 15.0}
                ]
            }
        }
    ]
