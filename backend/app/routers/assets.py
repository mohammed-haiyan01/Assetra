import json
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from ..database import get_db
from ..models import Asset, HistoricalPrice
from ..schemas import AssetResponse, AssetDetailResponse, HistoricalPricePoint
from ..seed_data import refresh_all_market_data
from ..services.chart_data import get_asset_chart_series

router = APIRouter(prefix="/api/assets", tags=["Assets"])


def serialize_asset(asset: Asset) -> dict:
    meta = {}
    if asset.asset_metadata:
        try:
            meta = json.loads(asset.asset_metadata)
        except Exception:
            meta = {}
    return {
        "id": asset.id,
        "symbol": asset.symbol,
        "name": asset.name,
        "category": asset.category,
        "current_price": asset.current_price,
        "currency": asset.currency,
        "fx_rate_to_inr": asset.fx_rate_to_inr,
        "price_in_inr": round(float(asset.current_price * asset.fx_rate_to_inr), 2),
        "price_label": asset.price_label,
        "unit_label": asset.unit_label,
        "allow_fractional": asset.allow_fractional,
        "market_calendar": asset.market_calendar,
        "trading_days_per_year": asset.trading_days_per_year,
        "risk_level": asset.risk_level,
        "description": asset.description,
        "volatility_1y": asset.volatility_1y,
        "cagr_3y": asset.cagr_3y,
        "sharpe_ratio": asset.sharpe_ratio,
        "max_drawdown": asset.max_drawdown,
        "change_24h_pct": asset.change_24h_pct,
        "market_cap_or_aum": asset.market_cap_or_aum,
        "expense_or_pe": asset.expense_or_pe,
        "asset_metadata": meta,
        "data_source": asset.data_source or "synthetic",
        "source_provider": asset.source_provider or "Synthetic GBM",
        "data_source_label": asset.data_source_label,
        "is_simulated": asset.is_simulated,
    }


@router.get("", response_model=List[AssetResponse])
def get_assets(
    category: Optional[str] = None,
    risk_level: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db)
):
    query = db.query(Asset)
    if category and isinstance(category, str) and category.lower() != "all":
        query = query.filter(Asset.category.ilike(category))
    if risk_level and isinstance(risk_level, str) and risk_level.lower() != "all":
        query = query.filter(Asset.risk_level.ilike(risk_level))
    if search and isinstance(search, str):
        search_fmt = f"%{search.strip()}%"
        query = query.filter(
            (Asset.symbol.ilike(search_fmt))
            | (Asset.name.ilike(search_fmt))
            | (Asset.category.ilike(search_fmt))
        )

    return [serialize_asset(a) for a in query.all()]


@router.post("/refresh-market-data")
def refresh_market_data(db: Session = Depends(get_db)):
    summary = refresh_all_market_data(db)
    real_count = sum(1 for v in summary.values() if v == "real")
    synthetic_count = sum(1 for v in summary.values() if v == "synthetic")
    return {
        "status": "ok",
        "real_count": real_count,
        "synthetic_count": synthetic_count,
        "sources": summary
    }


@router.get("/categories")
def get_categories():
    return [
        {
            "name": "Indian Stocks",
            "displayName": "Indian Stocks (NSE/BSE)",
            "description": "Corporate-action-adjusted Indian blue-chip equities quoted in INR (252 trading days/yr).",
            "benchmarkRisk": "Moderate",
            "unitLabel": "Shares",
            "priceLabel": "Adj. Close Price"
        },
        {
            "name": "US Stocks",
            "displayName": "US Stocks (NASDAQ/NYSE)",
            "description": "Leading US technology equities quoted in USD with FX conversion for global diversification.",
            "benchmarkRisk": "Moderate to High",
            "unitLabel": "Shares",
            "priceLabel": "Adj. Close (USD)"
        },
        {
            "name": "Gold",
            "displayName": "Gold & Bullion ETFs",
            "description": "24K Gold benchmarks (per gram) and Gold ETFs acting as inflation & crisis hedges.",
            "benchmarkRisk": "Low",
            "unitLabel": "Grams / ETF Units",
            "priceLabel": "Benchmark / ETF Price"
        },
        {
            "name": "Mutual Funds",
            "displayName": "Mutual Funds (NAV)",
            "description": "Diversified index, flexi-cap, and mid-cap mutual fund schemes tracked by daily AMFI NAV.",
            "benchmarkRisk": "Moderate to High",
            "unitLabel": "MF Units",
            "priceLabel": "NAV"
        },
        {
            "name": "Forex",
            "displayName": "Forex / Currency Pairs",
            "description": "Major and emerging currency exchange rates traded 24x5 (260 days/yr) for macro currency hedging.",
            "benchmarkRisk": "Low",
            "unitLabel": "Currency Units",
            "priceLabel": "Exchange Rate"
        },
        {
            "name": "Cryptocurrencies",
            "displayName": "Cryptocurrencies (24/7)",
            "description": "Decentralized digital assets traded 24/7 (365 days/yr) with high volatility and asymmetric returns.",
            "benchmarkRisk": "Very High",
            "unitLabel": "Coins / Tokens",
            "priceLabel": "Spot Price (USD)"
        }
    ]


@router.get("/{symbol}", response_model=AssetDetailResponse)
def get_asset_detail(symbol: str, db: Session = Depends(get_db)):
    asset = db.query(Asset).filter(Asset.symbol == symbol.upper()).first()
    if not asset:
        raise HTTPException(status_code=404, detail=f"Asset with symbol {symbol} not found.")

    prices = (
        db.query(HistoricalPrice)
        .filter(HistoricalPrice.symbol == asset.symbol)
        .order_by(HistoricalPrice.date.asc())
        .all()
    )

    history = [
        HistoricalPricePoint(
            date=p.date,
            close_price=p.close_price,
            daily_return=p.daily_return,
            data_source=p.data_source or asset.data_source or "synthetic"
        )
        for p in prices
    ]

    data = serialize_asset(asset)
    data["historical_prices"] = history
    return data


@router.get("/{symbol}/chart")
def get_asset_chart(
    symbol: str,
    range: str = Query("1Y", description="Chart range: 1D, 1W, 1M, 6M, 1Y, 5Y"),
    db: Session = Depends(get_db),
):
    asset = db.query(Asset).filter(Asset.symbol == symbol.upper()).first()
    if not asset:
        raise HTTPException(status_code=404, detail=f"Asset with symbol {symbol} not found.")
    return get_asset_chart_series(asset, db, range_key=range)
