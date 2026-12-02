from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Asset

router = APIRouter(prefix="/api/market", tags=["Market Overview"])

@router.get("/overview")
def get_market_overview(db: Session = Depends(get_db)):
    assets = db.query(Asset).all()
    if not assets:
        return {"status": "empty", "message": "No assets available yet."}

    sorted_by_change = sorted(assets, key=lambda a: a.change_24h_pct, reverse=True)
    top_gainers = [
        {
            "symbol": a.symbol,
            "name": a.name,
            "category": a.category,
            "current_price": a.current_price,
            "currency": a.currency,
            "price_in_inr": round(float(a.current_price * a.fx_rate_to_inr), 2),
            "price_label": a.price_label,
            "data_source": a.data_source or "synthetic",
            "change_24h_pct": a.change_24h_pct,
            "risk_level": a.risk_level
        }
        for a in sorted_by_change[:4]
    ]

    top_losers = [
        {
            "symbol": a.symbol,
            "name": a.name,
            "category": a.category,
            "current_price": a.current_price,
            "currency": a.currency,
            "price_in_inr": round(float(a.current_price * a.fx_rate_to_inr), 2),
            "price_label": a.price_label,
            "data_source": a.data_source or "synthetic",
            "change_24h_pct": a.change_24h_pct,
            "risk_level": a.risk_level
        }
        for a in reversed(sorted_by_change[-4:])
    ]

    cat_stats = {}
    for a in assets:
        cat = a.category
        if cat not in cat_stats:
            cat_stats[cat] = {"count": 0, "sum_vol": 0.0, "sum_cagr": 0.0, "sum_sharpe": 0.0}
        cat_stats[cat]["count"] += 1
        cat_stats[cat]["sum_vol"] += a.volatility_1y
        cat_stats[cat]["sum_cagr"] += a.cagr_3y
        cat_stats[cat]["sum_sharpe"] += a.sharpe_ratio

    category_summary = [
        {
            "category": cat,
            "asset_count": data["count"],
            "avg_volatility": round(data["sum_vol"] / data["count"], 2),
            "avg_cagr": round(data["sum_cagr"] / data["count"], 2),
            "avg_sharpe": round(data["sum_sharpe"] / data["count"], 2)
        }
        for cat, data in cat_stats.items()
    ]

    real_count = sum(1 for a in assets if (a.data_source or "synthetic") == "real")
    synthetic_count = len(assets) - real_count

    return {
        "total_tracked_assets": len(assets),
        "real_data_assets": real_count,
        "synthetic_data_assets": synthetic_count,
        "top_gainers": top_gainers,
        "top_losers": top_losers,
        "category_summary": category_summary,
        "market_sentiment_index": 62,
        "market_sentiment_label": "Constructive Multi-Asset Risk Appetite",
        "data_notice": f"{real_count} live market series (yfinance/AMFI) and {synthetic_count} synthetic demo series."
    }
