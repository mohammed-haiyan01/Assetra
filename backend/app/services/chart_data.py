"""
Chart data service providing multi-range OHLC + Line series for Assetra assets.

Supported ranges: 1D, 1W, 1M, 6M, 1Y, 5Y.
- 1D uses real 5-minute intraday bars (yfinance 5m for stocks/gold/forex; CoinGecko or yfinance 5m for crypto).
  When a market is closed, returns the last trading session and freshness = "Market closed".
- 1W..5Y fetch real OHLC history (with DB HistoricalPrice fallback if offline or for Mutual Funds).
- Mutual Funds always return "NAV updated daily" and animate=False.
"""

from __future__ import annotations

import logging
import threading
import time as pytime
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx
from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..models import Asset, HistoricalPrice
from .live_quotes import (
    GOLD_TROY_OZ_TO_GRAMS,
    IST_TZ,
    LIVE_QUOTES_DISCLAIMER,
    NY_TZ,
    compute_freshness_label,
    is_market_open,
)
from .market_data_fetcher import REAL_DATA_SOURCES

logger = logging.getLogger(__name__)

VALID_CHART_RANGES = ("1D", "1W", "1M", "6M", "1Y", "5Y")
_CHART_LOCK = threading.Lock()
_CHART_CACHE: Dict[Tuple[str, str], Tuple[float, Dict[str, Any]]] = {}


def clear_chart_cache() -> None:
    with _CHART_LOCK:
        _CHART_CACHE.clear()


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _format_point(label: str, ts_iso: str, o: float, h: float, l: float, c: float, decimals: int) -> Dict[str, Any]:
    o_r = round(float(o), decimals)
    h_r = round(max(float(h), o_r, float(c)), decimals)
    l_r = round(min(float(l), o_r, float(c)), decimals)
    c_r = round(float(c), decimals)
    return {
        "label": label,
        "date": label,
        "timestamp": ts_iso,
        "open": o_r,
        "high": h_r,
        "low": l_r,
        "close": c_r,
        "close_price": c_r,
        "wickRange": [l_r, h_r],
    }


def _local_tz_for_asset(category: str, symbol: str):
    if category == "Indian Stocks" or symbol == "GOLD_BEES" or category == "Mutual Funds":
        return IST_TZ
    if category == "Cryptocurrencies":
        return timezone.utc
    return NY_TZ


def _fetch_yfinance_ohlc(ticker: str, period: str, interval: str) -> List[Dict[str, Any]]:
    import yfinance as yf

    df = yf.Ticker(ticker).history(period=period, interval=interval, auto_adjust=True)
    if df is None or df.empty or "Close" not in df.columns:
        return []

    bars: List[Dict[str, Any]] = []
    for idx, row in df.iterrows():
        c = row.get("Close")
        if c is None or c != c or float(c) <= 0:
            continue
        o = row.get("Open", c)
        h = row.get("High", c)
        l = row.get("Low", c)
        o = c if (o is None or o != o) else o
        h = c if (h is None or h != h) else h
        l = c if (l is None or l != l) else l
        py_ts = idx.to_pydatetime() if hasattr(idx, "to_pydatetime") else idx
        bars.append(
            {
                "dt_raw": py_ts,
                "dt_utc": _ensure_utc(py_ts),
                "open": float(o),
                "high": float(h),
                "low": float(l),
                "close": float(c),
            }
        )
    return bars


def _fetch_coingecko_1d_ohlc(coin_id: str) -> List[Dict[str, Any]]:
    """Fetch 24h prices from CoinGecko and bin into 15-minute OHLC bars."""
    url = f"https://api.coingecko.com/api/v3/coins/{coin_id}/market_chart"
    try:
        resp = httpx.get(url, params={"vs_currency": "usd", "days": "1"}, timeout=8.0)
        if resp.status_code != 200:
            return []
        prices = resp.json().get("prices", [])
        if not prices:
            return []
    except Exception as exc:
        logger.warning(f"CoinGecko 1D chart failed for {coin_id}: {exc}")
        return []

    # Bucket into 15-minute intervals for clean OHLC candles
    buckets: Dict[int, List[Tuple[datetime, float]]] = {}
    for ts_ms, price in prices:
        p = float(price)
        if p <= 0:
            continue
        dt = datetime.fromtimestamp(float(ts_ms) / 1000.0, tz=timezone.utc)
        bucket_epoch = int((dt.timestamp() // 900) * 900)
        buckets.setdefault(bucket_epoch, []).append((dt, p))

    bars: List[Dict[str, Any]] = []
    for b_epoch in sorted(buckets.keys()):
        pts = buckets[b_epoch]
        vals = [p for _, p in pts]
        dt_utc = datetime.fromtimestamp(b_epoch, tz=timezone.utc)
        bars.append(
            {
                "dt_raw": dt_utc,
                "dt_utc": dt_utc,
                "open": vals[0],
                "high": max(vals),
                "low": min(vals),
                "close": vals[-1],
            }
        )
    return bars


def _bars_to_last_session_1d(bars: List[Dict[str, Any]], tz, decimals: int, limit_hours: Optional[int] = None) -> Tuple[List[Dict[str, Any]], Optional[str], Optional[datetime]]:
    if not bars:
        return [], None, None

    if limit_hours is not None:
        cutoff = bars[-1]["dt_utc"] - timedelta(hours=limit_hours)
        session_bars = [b for b in bars if b["dt_utc"] >= cutoff]
        session_date = bars[-1]["dt_utc"].astimezone(tz).strftime("%Y-%m-%d")
    else:
        local_dates = [b["dt_utc"].astimezone(tz).date() for b in bars]
        last_date = max(local_dates)
        session_date = last_date.strftime("%Y-%m-%d")
        session_bars = [b for b, d in zip(bars, local_dates) if d == last_date]

    out: List[Dict[str, Any]] = []
    for b in session_bars:
        local_dt = b["dt_utc"].astimezone(tz)
        out.append(
            _format_point(
                label=local_dt.strftime("%H:%M"),
                ts_iso=b["dt_utc"].isoformat(),
                o=b["open"],
                h=b["high"],
                l=b["low"],
                c=b["close"],
                decimals=decimals,
            )
        )
    return out, session_date, session_bars[-1]["dt_utc"] if session_bars else None


def _db_fallback_points(asset: Asset, db: Session, range_key: str) -> Tuple[List[Dict[str, Any]], Optional[str], Optional[datetime]]:
    rows = (
        db.query(HistoricalPrice)
        .filter(HistoricalPrice.symbol == asset.symbol)
        .order_by(HistoricalPrice.date.asc())
        .all()
    )
    if not rows:
        return [], None, None

    days_lookup = {"1D": 5, "1W": 7, "1M": 30, "6M": 180, "1Y": 365, "5Y": 1900}
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days_lookup.get(range_key, 365))).strftime("%Y-%m-%d")
    sliced = [r for r in rows if r.date >= cutoff]
    if len(sliced) < 2:
        sliced = rows[-min(len(rows), 10) :]

    # For 5Y fallback on large daily history, aggregate weekly OHLC cleanly
    if range_key == "5Y" and len(sliced) > 300:
        step = max(1, len(sliced) // 220)
        agg = []
        for i in range(0, len(sliced), step):
            chunk = sliced[i : i + step]
            closes = [float(x.close_price) for x in chunk]
            prev_c = float(sliced[i - 1].close_price) if i > 0 else closes[0]
            agg.append((chunk[-1].date, prev_c, max(closes + [prev_c]), min(closes + [prev_c]), closes[-1]))
        decimals = 4 if float(asset.current_price) < 10 else 2
        pts = [
            _format_point(dt, f"{dt}T15:30:00+00:00", o, h, l, c, decimals)
            for dt, o, h, l, c in agg
        ]
        last_dt = datetime.strptime(sliced[-1].date, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        return pts, sliced[-1].date, last_dt

    decimals = 4 if float(asset.current_price) < 10 else 2
    pts = []
    prev = float(sliced[0].close_price)
    for r in sliced:
        c = float(r.close_price)
        pts.append(
            _format_point(
                label=r.date,
                ts_iso=f"{r.date}T15:30:00+00:00",
                o=prev,
                h=max(prev, c),
                l=min(prev, c),
                c=c,
                decimals=decimals,
            )
        )
        prev = c

    last_dt = datetime.strptime(sliced[-1].date, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    return pts, sliced[-1].date, last_dt


def get_asset_chart_series(
    asset: Asset,
    db: Session,
    range_key: str = "1Y",
    now_utc: Optional[datetime] = None,
    bypass_cache: bool = False,
) -> Dict[str, Any]:
    rk = (range_key or "1Y").strip().upper()
    if rk not in VALID_CHART_RANGES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported chart range '{range_key}'. Valid ranges: {', '.join(VALID_CHART_RANGES)}.",
        )

    now = _ensure_utc(now_utc or datetime.now(timezone.utc))
    sym = asset.symbol.upper()
    ttl = 30 if rk == "1D" else 120

    with _CHART_LOCK:
        cached = _CHART_CACHE.get((sym, rk))
        if not bypass_cache and cached and (pytime.monotonic() - cached[0]) < ttl:
            payload = dict(cached[1])
            last_ts = datetime.fromisoformat(payload["last_updated"]) if payload.get("last_updated") else None
            payload["market_open"] = is_market_open(asset.category, sym, now)
            payload["freshness"] = compute_freshness_label(
                asset.category,
                sym,
                payload["data_source"],
                last_ts,
                now,
                is_delayed_source=True,
            )
            return payload

    decimals = 4 if float(asset.current_price) < 10 else 2
    tz = _local_tz_for_asset(asset.category, sym)
    cfg = REAL_DATA_SOURCES.get(sym)
    data_source = (asset.data_source or "synthetic").lower()
    provider_label = asset.source_provider or "SQLite Cache"

    points: List[Dict[str, Any]] = []
    session_date: Optional[str] = None
    last_ts: Optional[datetime] = None

    if data_source == "real" and asset.category != "Mutual Funds" and cfg:
        try:
            if rk == "1D":
                if cfg["type"] == "yfinance":
                    bars = _fetch_yfinance_ohlc(cfg["ticker"], period="5d", interval="5m")
                    points, session_date, last_ts = _bars_to_last_session_1d(bars, tz, decimals)
                    if points:
                        provider_label = f"yfinance ({cfg['ticker']} 5m)"
                elif cfg["type"] == "gold_inr_gram":
                    gold_bars = _fetch_yfinance_ohlc(cfg["gold_ticker"], period="5d", interval="5m")
                    fx_bars = _fetch_yfinance_ohlc(cfg["fx_ticker"], period="5d", interval="5m")
                    if gold_bars and fx_bars:
                        fx_idx = 0
                        combined = []
                        for gb in gold_bars:
                            while fx_idx + 1 < len(fx_bars) and fx_bars[fx_idx + 1]["dt_utc"] <= gb["dt_utc"]:
                                fx_idx += 1
                            fx = fx_bars[fx_idx]["close"]
                            combined.append(
                                {
                                    "dt_raw": gb["dt_raw"],
                                    "dt_utc": gb["dt_utc"],
                                    "open": (gb["open"] * fx) / GOLD_TROY_OZ_TO_GRAMS,
                                    "high": (gb["high"] * fx) / GOLD_TROY_OZ_TO_GRAMS,
                                    "low": (gb["low"] * fx) / GOLD_TROY_OZ_TO_GRAMS,
                                    "close": (gb["close"] * fx) / GOLD_TROY_OZ_TO_GRAMS,
                                }
                            )
                        points, session_date, last_ts = _bars_to_last_session_1d(combined, tz, decimals)
                        if points:
                            provider_label = "yfinance (GC=F × INR=X 5m)"
                elif cfg["type"] == "crypto":
                    bars = _fetch_yfinance_ohlc(cfg["yf_ticker"], period="2d", interval="5m")
                    if bars:
                        points, session_date, last_ts = _bars_to_last_session_1d(
                            bars, timezone.utc, decimals, limit_hours=24
                        )
                        provider_label = f"yfinance ({cfg['yf_ticker']} 5m)"
                    else:
                        cg_bars = _fetch_coingecko_1d_ohlc(cfg["coingecko_id"])
                        if cg_bars:
                            points, session_date, last_ts = _bars_to_last_session_1d(
                                cg_bars, timezone.utc, decimals, limit_hours=24
                            )
                            provider_label = f"CoinGecko ({cfg['coingecko_id']} 24h)"
            else:
                range_params = {
                    "1W": ("7d", "1h"),
                    "1M": ("1mo", "1d"),
                    "6M": ("6mo", "1d"),
                    "1Y": ("1y", "1d"),
                    "5Y": ("5y", "1wk"),
                }
                period, interval = range_params[rk]
                if cfg["type"] in ("yfinance", "crypto"):
                    ticker = cfg["ticker"] if cfg["type"] == "yfinance" else cfg["yf_ticker"]
                    bars = _fetch_yfinance_ohlc(ticker, period=period, interval=interval)
                    if bars:
                        fmt = "%m-%d %H:%M" if rk == "1W" else "%Y-%m-%d"
                        points = [
                            _format_point(
                                label=b["dt_utc"].astimezone(tz).strftime(fmt),
                                ts_iso=b["dt_utc"].isoformat(),
                                o=b["open"],
                                h=b["high"],
                                l=b["low"],
                                c=b["close"],
                                decimals=decimals,
                            )
                            for b in bars
                        ]
                        last_ts = bars[-1]["dt_utc"]
                        session_date = last_ts.astimezone(tz).strftime("%Y-%m-%d")
                        provider_label = f"yfinance ({ticker} {interval})"
                elif cfg["type"] == "gold_inr_gram":
                    gold_bars = _fetch_yfinance_ohlc(cfg["gold_ticker"], period=period, interval=interval)
                    fx_bars = _fetch_yfinance_ohlc(cfg["fx_ticker"], period=period, interval=interval)
                    if gold_bars and fx_bars:
                        fx_idx = 0
                        fmt = "%m-%d %H:%M" if rk == "1W" else "%Y-%m-%d"
                        for gb in gold_bars:
                            while fx_idx + 1 < len(fx_bars) and fx_bars[fx_idx + 1]["dt_utc"] <= gb["dt_utc"]:
                                fx_idx += 1
                            fx = fx_bars[fx_idx]["close"]
                            points.append(
                                _format_point(
                                    label=gb["dt_utc"].astimezone(tz).strftime(fmt),
                                    ts_iso=gb["dt_utc"].isoformat(),
                                    o=(gb["open"] * fx) / GOLD_TROY_OZ_TO_GRAMS,
                                    h=(gb["high"] * fx) / GOLD_TROY_OZ_TO_GRAMS,
                                    l=(gb["low"] * fx) / GOLD_TROY_OZ_TO_GRAMS,
                                    c=(gb["close"] * fx) / GOLD_TROY_OZ_TO_GRAMS,
                                    decimals=decimals,
                                )
                            )
                        last_ts = gold_bars[-1]["dt_utc"]
                        session_date = last_ts.astimezone(tz).strftime("%Y-%m-%d")
                        provider_label = f"yfinance (GC=F × INR=X {interval})"
        except Exception as exc:
            logger.warning(f"Chart live fetch failed for {sym} ({rk}): {exc}")

    if not points:
        points, session_date, last_ts = _db_fallback_points(asset, db, rk)

    market_open = is_market_open(asset.category, sym, now)
    freshness = compute_freshness_label(
        asset.category,
        sym,
        data_source,
        last_ts,
        now,
        is_delayed_source=True,
    )
    animate = (asset.category != "Mutual Funds") and (data_source == "real")

    payload = {
        "symbol": sym,
        "range": rk,
        "currency": asset.currency,
        "price_label": asset.price_label,
        "data_source": data_source,
        "provider": provider_label,
        "market_open": market_open,
        "freshness": freshness,
        "session_date": session_date,
        "last_updated": last_ts.isoformat() if last_ts else None,
        "animate": animate,
        "disclaimer": LIVE_QUOTES_DISCLAIMER,
        "points": points,
    }

    with _CHART_LOCK:
        _CHART_CACHE[(sym, rk)] = (pytime.monotonic(), payload)

    return payload
