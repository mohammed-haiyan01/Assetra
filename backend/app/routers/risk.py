from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import Dict, List, Tuple
import numpy as np
from ..database import get_db
from ..models import Asset, HistoricalPrice
from ..schemas import (
    RiskAnalyzePortfolioRequest,
    PortfolioRiskAnalysisResponse,
    PortfolioMetrics,
    CorrelationMatrixResponse,
    AssetContribution
)
from ..services.quant_engine import compute_portfolio_simulation, compute_asset_metrics

router = APIRouter(prefix="/api/risk", tags=["Risk Analysis"])


def get_asset_prices_data(
    symbols: List[str],
    db: Session,
    base_currency: str = "INR"
) -> Tuple[List[str], np.ndarray, int]:
    """
    Fetches historical prices across assets with different market calendars (252d, 260d, 365d)
    and currencies (INR, USD), aligns them onto a common date index with LOCF forward-fill,
    and converts USD assets to INR (or vice versa) using USDINR historical series.
    Returns (dates, T x K matrix, annualization_days).
    """
    unique_symbols = list(dict.fromkeys([s.upper() for s in symbols]))
    db_assets = {a.symbol: a for a in db.query(Asset).filter(Asset.symbol.in_(unique_symbols)).all()}
    if not db_assets:
        raise HTTPException(status_code=400, detail="Requested assets not found.")

    calendars = {db_assets[s].trading_days_per_year for s in unique_symbols if s in db_assets}
    if calendars == {365}:
        annualization_days = 365
        include_weekends = True
    elif calendars == {260}:
        annualization_days = 260
        include_weekends = False
    else:
        annualization_days = 252
        include_weekends = False

    fetch_symbols = list(set(unique_symbols + ["USDINR"]))
    prices = (
        db.query(HistoricalPrice.date, HistoricalPrice.symbol, HistoricalPrice.close_price)
        .filter(HistoricalPrice.symbol.in_(fetch_symbols))
        .order_by(HistoricalPrice.date.asc())
        .all()
    )
    if not prices:
        raise HTTPException(status_code=400, detail="No historical price records found for specified symbols.")

    by_symbol: Dict[str, Dict[str, float]] = {}
    all_dates_set = set()
    for date_str, sym, pr in prices:
        if sym not in by_symbol:
            by_symbol[sym] = {}
        by_symbol[sym][date_str] = float(pr)
        if sym in unique_symbols:
            all_dates_set.add(date_str)

    candidate_dates = sorted(all_dates_set)
    if not include_weekends:
        candidate_dates = [
            d for d in candidate_dates
            if datetime.strptime(d, "%Y-%m-%d").weekday() < 5
        ]

    first_dates = [min(by_symbol[s].keys()) for s in unique_symbols if s in by_symbol and by_symbol[s]]
    if len(first_dates) != len(unique_symbols):
        raise HTTPException(status_code=400, detail="Missing historical price records for one or more symbols.")
    start_cutoff = max(first_dates)

    eval_dates = [d for d in candidate_dates if d >= start_cutoff]
    if len(eval_dates) < 2:
        raise HTTPException(status_code=400, detail="Insufficient overlapping price dates across selected assets.")

    usdinr_map = by_symbol.get("USDINR", {})
    last_fx = 84.20
    if usdinr_map:
        prior_fx_dates = [dt for dt in sorted(usdinr_map.keys()) if dt <= eval_dates[0]]
        last_fx = usdinr_map[prior_fx_dates[-1]] if prior_fx_dates else usdinr_map[min(usdinr_map.keys())]

    fx_series = np.zeros(len(eval_dates), dtype=float)
    for i, d in enumerate(eval_dates):
        if d in usdinr_map:
            last_fx = usdinr_map[d]
        fx_series[i] = last_fx

    mat = np.zeros((len(eval_dates), len(symbols)), dtype=float)
    for j, raw_sym in enumerate(symbols):
        sym = raw_sym.upper()
        sym_map = by_symbol[sym]
        asset = db_assets[sym]

        prior_dates = [dt for dt in sorted(sym_map.keys()) if dt <= eval_dates[0]]
        last_p = sym_map[prior_dates[-1]] if prior_dates else sym_map[min(sym_map.keys())]

        for i, d in enumerate(eval_dates):
            if d in sym_map:
                last_p = sym_map[d]

            if base_currency.upper() == "USD":
                if asset.currency.upper() == "INR":
                    mat[i, j] = last_p / max(fx_series[i], 1e-6)
                else:
                    mat[i, j] = last_p
            else:
                if asset.currency.upper() == "USD":
                    mat[i, j] = last_p * fx_series[i]
                else:
                    mat[i, j] = last_p

    return eval_dates, mat, annualization_days


@router.post("/analyze-portfolio", response_model=PortfolioRiskAnalysisResponse)
def analyze_portfolio_risk(payload: RiskAnalyzePortfolioRequest, db: Session = Depends(get_db)):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Portfolio must contain at least one asset allocation.")

    total_weight = sum(item.weight_pct for item in payload.items)
    if abs(total_weight - 100.0) > 0.5:
        raise HTTPException(
            status_code=400,
            detail=f"Total allocation must equal 100.0%. Current total is {total_weight:.1f}%."
        )

    symbols = [item.symbol.upper() for item in payload.items]
    weights_dict = {item.symbol.upper(): float(item.weight_pct) for item in payload.items}

    db_assets = {a.symbol: a for a in db.query(Asset).filter(Asset.symbol.in_(symbols)).all()}
    for s in symbols:
        if s not in db_assets:
            raise HTTPException(status_code=404, detail=f"Asset symbol {s} not recognized.")

    allow_frac_map = {s: db_assets[s].allow_fractional for s in symbols}
    dates, mat, ann_days = get_asset_prices_data(symbols, db, base_currency=payload.currency)

    sim_result = compute_portfolio_simulation(
        dates=dates,
        symbols=symbols,
        prices_matrix=mat,
        weights_dict=weights_dict,
        initial_amount=payload.initial_amount,
        annualization_days=ann_days,
        allow_fractional_map=allow_frac_map
    )

    m = sim_result["metrics"]
    metrics_obj = PortfolioMetrics(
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

    contributions = []
    has_synthetic = False
    for c in sim_result["asset_contributions"]:
        sym = c["symbol"]
        ds = db_assets[sym].data_source or "synthetic"
        if ds != "real":
            has_synthetic = True
        contributions.append(AssetContribution(
            symbol=sym,
            name=db_assets[sym].name,
            category=db_assets[sym].category,
            weight_pct=c["weight_pct"],
            risk_contribution_pct=c["risk_contribution_pct"],
            volatility_individual=c["volatility_individual"],
            cagr_individual=c["cagr_individual"],
            data_source=ds
        ))

    vol = m["annualized_volatility"]
    hhi = m["herfindahl_index"]
    div_score = m["diversification_score"]
    ccy_sym = "$" if payload.currency.upper() == "USD" else "₹"

    explanation_parts = [
        f"This multi-asset portfolio exhibits an annualized volatility of {vol}%, categorizing it as {m['risk_category']}.",
        f"The 95% 1-day Value at Risk (VaR) is estimated at {m['var_95']}% (approx {ccy_sym}{sim_result['var_95_amount']:,.2f} on a {ccy_sym}{payload.initial_amount:,.2f} base), meaning on 95 out of 100 days, daily simulated losses would not exceed this threshold.",
    ]
    if hhi > 0.35:
        explanation_parts.append(f"Concentration risk is elevated (HHI: {hhi:.3f}, Diversification Score: {div_score}/100) because capital is concentrated in few positions.")
    else:
        explanation_parts.append(f"The portfolio achieves strong cross-asset diversification (Score: {div_score}/100), dampening single-asset downside shocks.")

    return PortfolioRiskAnalysisResponse(
        metrics=metrics_obj,
        concentration_level=sim_result["concentration_level"],
        herfindahl_index=m["herfindahl_index"],
        var_95_amount=sim_result["var_95_amount"],
        asset_contributions=contributions,
        correlation_matrix=CorrelationMatrixResponse(
            symbols=sim_result["correlation_matrix"]["symbols"],
            matrix=sim_result["correlation_matrix"]["matrix"]
        ),
        has_synthetic_data=has_synthetic,
        risk_explanation=" ".join(explanation_parts)
    )


@router.get("/analyze-asset/{symbol}")
def analyze_asset_risk(symbol: str, db: Session = Depends(get_db)):
    asset = db.query(Asset).filter(Asset.symbol == symbol.upper()).first()
    if not asset:
        raise HTTPException(status_code=404, detail=f"Asset {symbol} not found.")

    prices = (
        db.query(HistoricalPrice)
        .filter(HistoricalPrice.symbol == asset.symbol)
        .order_by(HistoricalPrice.date.asc())
        .all()
    )
    if len(prices) < 2:
        raise HTTPException(status_code=400, detail="Insufficient price points.")

    prices_arr = np.array([p.close_price for p in prices], dtype=float)
    metrics = compute_asset_metrics(list(prices_arr), trading_days_per_year=asset.trading_days_per_year)

    cum_peaks = np.maximum.accumulate(prices_arr)
    drawdowns = (prices_arr - cum_peaks) / np.maximum(cum_peaks, 1e-8) * 100.0

    step = max(1, len(prices) // 50)
    dd_points = [{"date": p.date, "drawdown_pct": round(float(drawdowns[i]), 2)} for i, p in enumerate(prices) if i % step == 0]

    return {
        "symbol": asset.symbol,
        "name": asset.name,
        "category": asset.category,
        "currency": asset.currency,
        "price_label": asset.price_label,
        "unit_label": asset.unit_label,
        "market_calendar": asset.market_calendar,
        "data_source": asset.data_source or "synthetic",
        "risk_level": asset.risk_level,
        "current_price": asset.current_price,
        "metrics": metrics,
        "drawdown_history": dd_points,
        "educational_notes": f"{asset.name} ({asset.category}) uses {asset.market_calendar} and is classified as {asset.risk_level} risk with an annualized volatility of {metrics['volatility']}%. Maximum historical drawdown reached {metrics['max_drawdown']}%."
    }
