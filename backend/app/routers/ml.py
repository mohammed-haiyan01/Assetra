from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Asset, HistoricalPrice
from ..services.ml_engine import (
    run_all_assets_volatility_forecast,
    run_asset_risk_clustering,
    run_volatility_forecast,
)

router = APIRouter(prefix="/api/ml", tags=["Machine Learning"])


def _load_asset_series(asset: Asset, db: Session) -> tuple[List[str], List[float], str]:
    """Load chronological prices for an asset, ensuring only genuinely 'real' rows are treated as real."""
    rows = (
        db.query(HistoricalPrice)
        .filter(HistoricalPrice.symbol == asset.symbol)
        .order_by(HistoricalPrice.date.asc())
        .all()
    )
    if (asset.data_source or "synthetic").lower() != "real":
        return ([r.date for r in rows], [float(r.close_price) for r in rows], "synthetic")

    real_rows = [r for r in rows if (r.data_source or asset.data_source).lower() == "real"]
    if len(real_rows) < 30:
        return ([r.date for r in rows], [float(r.close_price) for r in rows], "synthetic")
    return ([r.date for r in real_rows], [float(r.close_price) for r in real_rows], "real")


@router.get("/risk-clusters")
def get_risk_clusters(db: Session = Depends(get_db)):
    """Run K-Means risk clustering across all non-synthetic assets with silhouette evaluation (k = 2..6)."""
    assets = db.query(Asset).order_by(Asset.id.asc()).all()
    nifty_asset = next((a for a in assets if a.symbol == "NIFTY50_INDEX"), None)
    nifty_dates: Optional[List[str]] = None
    nifty_prices: Optional[List[float]] = None
    if nifty_asset is not None:
        nd, np_prices, n_src = _load_asset_series(nifty_asset, db)
        if n_src == "real":
            nifty_dates, nifty_prices = nd, np_prices

    records = []
    for a in assets:
        dates, prices, src = _load_asset_series(a, db)
        records.append(
            {
                "symbol": a.symbol,
                "name": a.name,
                "category": a.category,
                "data_source": src,
                "trading_days_per_year": a.trading_days_per_year or 252,
                "dates": dates,
                "prices": prices,
            }
        )

    return run_asset_risk_clustering(records, nifty_dates=nifty_dates, nifty_prices=nifty_prices)


@router.get("/volatility-forecast")
def get_volatility_forecast(
    symbol: str = Query("RELIANCE", description="Asset symbol to forecast next 21 trading days' volatility"),
    db: Session = Depends(get_db),
):
    """Run chronological walk-forward 21-day volatility forecast vs Naive Persistence baseline."""
    sym = symbol.strip().upper()
    asset = db.query(Asset).filter(Asset.symbol == sym).first()
    if not asset:
        raise HTTPException(status_code=404, detail=f"Asset '{sym}' not found")

    dates, prices, src = _load_asset_series(asset, db)
    return run_volatility_forecast(
        symbol=asset.symbol,
        name=asset.name,
        category=asset.category,
        data_source=src,
        dates=dates,
        prices=prices,
        trading_days_per_year=asset.trading_days_per_year or 252,
        horizon=21,
    )


@router.get("/volatility-forecast-all")
def get_volatility_forecast_all(db: Session = Depends(get_db)):
    """Run chronological walk-forward 21-day volatility forecast across all 18 assets."""
    assets = db.query(Asset).order_by(Asset.id.asc()).all()
    records = []
    for a in assets:
        dates, prices, src = _load_asset_series(a, db)
        records.append(
            {
                "symbol": a.symbol,
                "name": a.name,
                "category": a.category,
                "data_source": src,
                "trading_days_per_year": a.trading_days_per_year or 252,
                "dates": dates,
                "prices": prices,
            }
        )
    return run_all_assets_volatility_forecast(records, horizon=21)
