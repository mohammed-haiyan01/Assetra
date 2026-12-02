from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Dict
from ..database import get_db
from ..models import Asset, VirtualPortfolio, PortfolioItem
from ..schemas import (
    PortfolioSimulationRequest,
    PortfolioSimulationResponse,
    PortfolioItemDetail,
    PortfolioMetrics,
    BacktestPoint
)
from ..services.quant_engine import compute_portfolio_simulation, compute_units_and_residual
from .risk import get_asset_prices_data

router = APIRouter(prefix="/api/simulations", tags=["Portfolio Simulator"])


def _get_usdinr_spot(db: Session) -> float:
    usdinr = db.query(Asset).filter(Asset.symbol == "USDINR").first()
    return float(usdinr.current_price) if usdinr else 84.20


def _price_in_base(asset: Asset, base_currency: str, usdinr_spot: float) -> float:
    if base_currency.upper() == "USD":
        if asset.currency.upper() == "INR":
            return asset.current_price / max(usdinr_spot, 1e-6)
        return asset.current_price
    else:
        if asset.currency.upper() == "USD":
            return asset.current_price * usdinr_spot
        return asset.current_price


def format_simulation_response(portfolio: VirtualPortfolio, db: Session) -> PortfolioSimulationResponse:
    items = db.query(PortfolioItem).filter(PortfolioItem.portfolio_id == portfolio.id).all()
    symbols = [item.symbol for item in items]
    weights_dict = {item.symbol: item.weight_pct for item in items}
    db_assets = {a.symbol: a for a in db.query(Asset).filter(Asset.symbol.in_(symbols)).all()}
    allow_frac_map = {s: db_assets[s].allow_fractional for s in symbols if s in db_assets}

    base_ccy = (portfolio.currency or "INR").upper()
    usdinr_spot = _get_usdinr_spot(db)
    dates, mat, ann_days = get_asset_prices_data(symbols, db, base_currency=base_ccy)
    sim_res = compute_portfolio_simulation(
        dates=dates,
        symbols=symbols,
        prices_matrix=mat,
        weights_dict=weights_dict,
        initial_amount=portfolio.initial_amount,
        annualization_days=ann_days,
        allow_fractional_map=allow_frac_map
    )
    per_asset_pnl = sim_res.get("per_asset_pnl", {})

    allocations = []
    category_totals: Dict[str, float] = {}
    has_synthetic = False

    for item in items:
        asset = db_assets.get(item.symbol)
        cat = asset.category if asset else "Other"
        category_totals[cat] = category_totals.get(cat, 0.0) + item.weight_pct

        native_price = asset.current_price if asset else 0.0
        native_ccy = asset.currency if asset else "INR"
        fx_rate = usdinr_spot if native_ccy == "USD" else 1.0
        price_base = _price_in_base(asset, base_ccy, usdinr_spot) if asset else 0.0
        allow_frac = asset.allow_fractional if asset else True
        ur = compute_units_and_residual(item.allocated_amount, price_base, allow_fractional=allow_frac)

        ds = asset.data_source if asset else "synthetic"
        if ds != "real":
            has_synthetic = True

        pnl_info = per_asset_pnl.get(item.symbol, {})
        sim_val = pnl_info.get("simulated_current_value", item.allocated_amount)
        pnl_amt = pnl_info.get("profit_loss_amount", 0.0)
        pnl_pct = pnl_info.get("profit_loss_pct", 0.0)

        allocations.append(PortfolioItemDetail(
            symbol=item.symbol,
            name=asset.name if asset else item.symbol,
            category=cat,
            weight_pct=item.weight_pct,
            allocated_amount=round(item.allocated_amount, 2),
            native_price=native_price,
            native_currency=native_ccy,
            fx_rate_to_inr=fx_rate,
            price_in_base=round(price_base, 4),
            unit_label=asset.unit_label if asset else "Units",
            allow_fractional=allow_frac,
            price_label=asset.price_label if asset else "Price",
            units=round(ur["units"], 6) if allow_frac or ur["units"] < 1 else int(ur["units"]),
            cash_residual=ur["cash_residual"],
            simulated_current_value=sim_val,
            profit_loss_amount=pnl_amt,
            profit_loss_pct=pnl_pct,
            data_source=ds or "synthetic",
            risk_level=asset.risk_level if asset else "Moderate"
        ))

    backtest_series = [
        BacktestPoint(
            date=pt["date"],
            portfolio_value=pt["portfolio_value"],
            benchmark_value=pt["benchmark_value"]
        )
        for pt in sim_res["backtest_series"]
    ]

    m = sim_res["metrics"]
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

    ccy_sym = "$" if base_ccy == "USD" else "₹"
    src_note = "Includes synthetic demo series." if has_synthetic else "All holdings use real historical data."
    ai_interp = (
        f"Multi-asset portfolio '{portfolio.name}' ({ccy_sym}{portfolio.initial_amount:,.2f} across {len(category_totals)} asset classes) "
        f"shows a simulated value of {ccy_sym}{m['total_value']:,.2f} ({'+' if m['total_pnl_amount'] >= 0 else ''}{m['total_pnl_pct']}% P&L), "
        f"annualized volatility of {m['annualized_volatility']}%, and Sharpe ratio of {m['sharpe_ratio']}. "
        f"Diversification score is {m['diversification_score']}/100 ({m['risk_category']}). {src_note}"
    )

    return PortfolioSimulationResponse(
        id=portfolio.id,
        name=portfolio.name,
        description=portfolio.description or "",
        initial_amount=portfolio.initial_amount,
        currency=base_ccy,
        metrics=metrics,
        allocations=allocations,
        category_breakdown=category_totals,
        backtest_series=backtest_series,
        has_synthetic_data=has_synthetic,
        ai_interpretation=ai_interp,
        created_at=portfolio.created_at
    )


@router.post("", response_model=PortfolioSimulationResponse)
def create_portfolio_simulation(payload: PortfolioSimulationRequest, db: Session = Depends(get_db)):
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
            raise HTTPException(status_code=404, detail=f"Asset symbol {s} is not found.")

    allow_frac_map = {s: db_assets[s].allow_fractional for s in symbols}
    base_ccy = (payload.currency or "INR").upper()
    usdinr_spot = _get_usdinr_spot(db)
    dates, mat, ann_days = get_asset_prices_data(symbols, db, base_currency=base_ccy)
    sim_res = compute_portfolio_simulation(
        dates=dates,
        symbols=symbols,
        prices_matrix=mat,
        weights_dict=weights_dict,
        initial_amount=payload.initial_amount,
        annualization_days=ann_days,
        allow_fractional_map=allow_frac_map
    )
    m = sim_res["metrics"]

    portfolio = VirtualPortfolio(
        name=payload.name,
        description=payload.description or "",
        initial_amount=payload.initial_amount,
        currency=base_ccy,
        expected_cagr=m["expected_cagr"],
        annualized_volatility=m["annualized_volatility"],
        sharpe_ratio=m["sharpe_ratio"],
        max_drawdown=m["max_drawdown"],
        var_95=m["var_95"],
        diversification_score=m["diversification_score"],
        risk_category=m["risk_category"]
    )
    db.add(portfolio)
    db.flush()

    for item in payload.items:
        sym = item.symbol.upper()
        asset = db_assets[sym]
        price_base = _price_in_base(asset, base_ccy, usdinr_spot)
        allocated_amt = (item.weight_pct / 100.0) * payload.initial_amount
        ur = compute_units_and_residual(allocated_amt, price_base, allow_fractional=asset.allow_fractional)

        db.add(PortfolioItem(
            portfolio_id=portfolio.id,
            symbol=sym,
            weight_pct=item.weight_pct,
            allocated_amount=round(allocated_amt, 2),
            units=round(ur["units"], 6)
        ))

    db.commit()
    db.refresh(portfolio)

    return format_simulation_response(portfolio, db)


@router.get("", response_model=List[PortfolioSimulationResponse])
def get_all_simulations(db: Session = Depends(get_db)):
    portfolios = db.query(VirtualPortfolio).order_by(VirtualPortfolio.created_at.desc()).all()
    results = []
    for p in portfolios:
        try:
            results.append(format_simulation_response(p, db))
        except Exception as e:
            print(f"Skipping simulation {p.id} due to error: {e}")
    return results


@router.get("/{portfolio_id}", response_model=PortfolioSimulationResponse)
def get_simulation_by_id(portfolio_id: int, db: Session = Depends(get_db)):
    portfolio = db.query(VirtualPortfolio).filter(VirtualPortfolio.id == portfolio_id).first()
    if not portfolio:
        raise HTTPException(status_code=404, detail="Simulation not found.")
    return format_simulation_response(portfolio, db)


@router.delete("/{portfolio_id}")
def delete_simulation(portfolio_id: int, db: Session = Depends(get_db)):
    portfolio = db.query(VirtualPortfolio).filter(VirtualPortfolio.id == portfolio_id).first()
    if not portfolio:
        raise HTTPException(status_code=404, detail="Simulation not found.")
    db.delete(portfolio)
    db.commit()
    return {"message": "Simulation deleted successfully.", "id": portfolio_id}
