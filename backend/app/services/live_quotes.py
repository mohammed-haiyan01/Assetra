"""
Live market quotes service for Assetra.

Providers:
- Public exchange WebSocket (`crypto_ws.py`) primary real-time source for Crypto (BTC, ETH, SOL) with 0s cache.
- CoinGecko batch simple/price + yfinance fallback for Crypto when WebSocket is unavailable (30s cached).
- yfinance batch download for Indian stocks (.NS), US stocks, Gold (GOLDBEES.NS & GC=F), and Forex pairs (30s cached).
- mfapi.in latest NAV endpoint for AMFI Mutual Funds ("NAV updated daily", animate=False, 30s cached).

Real-time WebSocket sources bypass the 30-second cache completely; delayed REST sources retain
15-60s (default 30s) caching to avoid rate limits.
Zero simulated/random ticks: freshness is honestly computed from real tick age (< 5s = "Live")
and source capability (delayed REST providers stay "Delayed").
"""

from __future__ import annotations

import logging
import threading
import time as pytime
from datetime import datetime, time, timezone
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo

import httpx
import pandas as pd
from sqlalchemy.orm import Session

from ..models import Asset, HistoricalPrice
from . import crypto_ws
from .market_data_fetcher import REAL_DATA_SOURCES
from .price_providers import get_provider_registry

logger = logging.getLogger(__name__)

IST_TZ = ZoneInfo("Asia/Kolkata")
NY_TZ = ZoneInfo("America/New_York")

DEFAULT_CACHE_TTL_SECONDS = 30
MIN_CACHE_TTL_SECONDS = 15
MAX_CACHE_TTL_SECONDS = 60
LIVE_FRESHNESS_MAX_AGE_SECONDS = 5.0

LIVE_QUOTES_DISCLAIMER = "Prices may be delayed. For education only."
GOLD_TROY_OZ_TO_GRAMS = 31.1034768

_CACHE_LOCK = threading.RLock()
_BATCH_CACHE: Dict[str, Any] = {
    "monotonic_ts": 0.0,
    "fetched_at": None,
    "quotes": {},
    "fx_rate_usd_inr": 84.20,
}
_LAST_REAL_QUOTES: Dict[str, Dict[str, Any]] = {}
_ASSET_META_CACHE: Dict[str, Dict[str, Any]] = {}


def clear_quote_cache(clear_last_real: bool = False) -> None:
    """Clears in-memory delayed quote cache (and optionally real-time / last-real state)."""
    with _CACHE_LOCK:
        _BATCH_CACHE["monotonic_ts"] = 0.0
        _BATCH_CACHE["fetched_at"] = None
        _BATCH_CACHE["quotes"] = {}
        if clear_last_real:
            _LAST_REAL_QUOTES.clear()
            _ASSET_META_CACHE.clear()
            get_provider_registry().clear_all_realtime_states()


def clamp_cache_ttl(ttl: int) -> int:
    return max(MIN_CACHE_TTL_SECONDS, min(MAX_CACHE_TTL_SECONDS, int(ttl)))


def _ensure_utc(dt: Optional[datetime]) -> datetime:
    if dt is None:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def is_market_open(category: str, symbol: str = "", now_utc: Optional[datetime] = None) -> bool:
    """
    Determines whether the market for an asset is currently open.
    - Crypto: 24x7
    - Forex & COMEX-derived Gold benchmark (GOLD_SGB): 24x5 (Sun 17:00 ET -> Fri 17:00 ET)
    - Indian Stocks & GOLD_BEES: NSE/BSE Mon-Fri 09:15-15:30 IST
    - US Stocks: NASDAQ/NYSE Mon-Fri 09:30-16:00 ET
    - Mutual Funds: priced daily after close (False for live intraday)
    """
    now = _ensure_utc(now_utc)
    cat = (category or "").strip()
    sym = (symbol or "").upper()

    if cat == "Cryptocurrencies":
        return True

    if cat == "Mutual Funds":
        return False

    if cat == "Indian Stocks" or sym == "GOLD_BEES":
        ist = now.astimezone(IST_TZ)
        if ist.weekday() >= 5:
            return False
        return time(9, 15) <= ist.time() <= time(15, 30)

    if cat == "US Stocks":
        ny = now.astimezone(NY_TZ)
        if ny.weekday() >= 5:
            return False
        return time(9, 30) <= ny.time() <= time(16, 0)

    if cat == "Forex" or sym == "GOLD_SGB" or cat == "Gold":
        ny = now.astimezone(NY_TZ)
        wd = ny.weekday()
        if wd == 5:  # Saturday
            return False
        if wd == 4 and ny.time() >= time(17, 0):  # Friday >= 17:00 ET
            return False
        if wd == 6 and ny.time() < time(17, 0):  # Sunday < 17:00 ET
            return False
        return True

    return True


def compute_freshness_label(
    category: str,
    symbol: str,
    data_source: str,
    quote_timestamp: Optional[datetime],
    now_utc: Optional[datetime] = None,
    is_delayed_source: bool = False,
) -> str:
    """
    Returns one of:
    - "Demo" (synthetic)
    - "NAV updated daily" (Mutual Funds on real data)
    - "Market closed" (outside trading session)
    - "Live" (market open, real-time source, and quote < 5s old)
    - "Delayed" (delayed REST source, market open with quote >= 5s old, or missing timestamp)
    """
    if (data_source or "synthetic").lower() != "real":
        return "Demo"

    if (category or "").strip() == "Mutual Funds":
        return "NAV updated daily"

    now = _ensure_utc(now_utc)
    if not is_market_open(category, symbol, now):
        return "Market closed"

    if is_delayed_source:
        return "Delayed"

    if quote_timestamp is None:
        return "Delayed"

    qts = _ensure_utc(quote_timestamp)
    age_seconds = max(0.0, (now - qts).total_seconds())
    if age_seconds < LIVE_FRESHNESS_MAX_AGE_SECONDS:
        return "Live"
    return "Delayed"


def convert_usd_to_inr(price: float, currency: str, usdinr_rate: float) -> Tuple[float, float]:
    """Converts native price to INR using current USD/INR rate when currency is USD."""
    ccy = (currency or "INR").upper()
    if ccy == "USD":
        fx = round(float(usdinr_rate), 4)
        return fx, round(float(price) * fx, 2)
    return 1.0, round(float(price), 2)


def _daily_index_to_utc(idx: Any, ticker: str) -> datetime:
    """Converts a daily date index from yfinance into an exchange-close UTC datetime."""
    dt = idx.to_pydatetime() if hasattr(idx, "to_pydatetime") else idx
    if isinstance(dt, datetime):
        d_date = dt.date()
    else:
        d_date = dt

    if ticker.endswith(".NS") or ticker.endswith(".BO"):
        local_dt = datetime.combine(d_date, time(15, 30), tzinfo=IST_TZ)
        return local_dt.astimezone(timezone.utc)
    if ticker.endswith("-USD"):
        return datetime.combine(d_date, time(23, 59), tzinfo=timezone.utc)
    if ticker.endswith("=X") or ticker == "GC=F":
        local_dt = datetime.combine(d_date, time(17, 0), tzinfo=NY_TZ)
        return local_dt.astimezone(timezone.utc)
    local_dt = datetime.combine(d_date, time(16, 0), tzinfo=NY_TZ)
    return local_dt.astimezone(timezone.utc)


def _extract_ticker_close_series(df: Optional[pd.DataFrame], ticker: str, single_mode: bool) -> Optional[pd.Series]:
    if df is None or df.empty:
        return None
    try:
        if isinstance(df.columns, pd.MultiIndex):
            if ticker not in df.columns.get_level_values(0):
                return None
            sub = df[ticker]
            if "Close" not in sub.columns:
                return None
            return sub["Close"].dropna()
        elif single_mode and "Close" in df.columns:
            return df["Close"].dropna()
    except Exception:
        return None
    return None


def _fetch_yfinance_quotes_batch(tickers: List[str]) -> Dict[str, Dict[str, Any]]:
    """
    Fetches latest quotes for multiple tickers in a single yfinance batch (daily + intraday 1m).
    Returns mapping of ticker -> {price, previous_close, change, change_pct, timestamp, provider}.
    """
    unique_tickers = list(dict.fromkeys([t for t in tickers if t]))
    if not unique_tickers:
        return {}

    import yfinance as yf

    single = len(unique_tickers) == 1
    daily_df = None
    intra_df = None

    try:
        daily_df = yf.download(
            unique_tickers,
            period="5d",
            interval="1d",
            group_by="ticker",
            progress=False,
            threads=True,
            auto_adjust=True,
        )
    except Exception as exc:
        logger.warning(f"yfinance batch daily download failed: {exc}")

    try:
        intra_df = yf.download(
            unique_tickers,
            period="1d",
            interval="1m",
            group_by="ticker",
            progress=False,
            threads=True,
            auto_adjust=True,
        )
    except Exception as exc:
        logger.warning(f"yfinance batch intraday download failed: {exc}")

    results: Dict[str, Dict[str, Any]] = {}
    for ticker in unique_tickers:
        daily_close = _extract_ticker_close_series(daily_df, ticker, single)
        intra_close = _extract_ticker_close_series(intra_df, ticker, single)

        price: Optional[float] = None
        prev_close: Optional[float] = None
        quote_ts: Optional[datetime] = None

        if intra_close is not None and len(intra_close) >= 1:
            price = float(intra_close.iloc[-1])
            raw_ts = intra_close.index[-1]
            py_ts = raw_ts.to_pydatetime() if hasattr(raw_ts, "to_pydatetime") else raw_ts
            quote_ts = _ensure_utc(py_ts)

            if daily_close is not None and len(daily_close) >= 1:
                last_daily_date = (
                    daily_close.index[-1].date()
                    if hasattr(daily_close.index[-1], "date")
                    else daily_close.index[-1]
                )
                intra_local_date = quote_ts.astimezone(
                    IST_TZ if ticker.endswith(".NS") else NY_TZ
                ).date()
                if intra_local_date > last_daily_date:
                    prev_close = float(daily_close.iloc[-1])
                elif len(daily_close) >= 2:
                    prev_close = float(daily_close.iloc[-2])
                else:
                    prev_close = float(intra_close.iloc[0])
            else:
                prev_close = float(intra_close.iloc[0])

        elif daily_close is not None and len(daily_close) >= 1:
            price = float(daily_close.iloc[-1])
            prev_close = float(daily_close.iloc[-2]) if len(daily_close) >= 2 else price
            quote_ts = _daily_index_to_utc(daily_close.index[-1], ticker)

        if price is None or price <= 0:
            continue

        prev = prev_close if (prev_close is not None and prev_close > 0) else price
        decimals = 4 if price < 10 else 2
        price_r = round(price, decimals)
        prev_r = round(prev, decimals)
        chg = round(price_r - prev_r, decimals)
        chg_pct = round(((price - prev) / max(prev, 1e-8)) * 100.0, 2)

        results[ticker] = {
            "price": price_r,
            "previous_close": prev_r,
            "change": chg,
            "change_pct": chg_pct,
            "timestamp": quote_ts,
            "provider": f"yfinance ({ticker})",
        }

    return results


def _fetch_coingecko_quotes_batch(coin_ids: List[str]) -> Dict[str, Dict[str, Any]]:
    """Fetches latest spot prices and 24h changes for all crypto coins in a single CoinGecko call."""
    unique_ids = list(dict.fromkeys([c for c in coin_ids if c]))
    if not unique_ids:
        return {}

    url = "https://api.coingecko.com/api/v3/simple/price"
    params = {
        "ids": ",".join(unique_ids),
        "vs_currencies": "usd",
        "include_24hr_change": "true",
        "include_last_updated_at": "true",
    }

    try:
        resp = httpx.get(url, params=params, timeout=8.0)
        if resp.status_code != 200:
            logger.warning(f"CoinGecko simple/price HTTP {resp.status_code}")
            return {}
        payload = resp.json() or {}
    except Exception as exc:
        logger.warning(f"CoinGecko batch fetch failed: {exc}")
        return {}

    results: Dict[str, Dict[str, Any]] = {}
    for cid in unique_ids:
        entry = payload.get(cid)
        if not isinstance(entry, dict) or "usd" not in entry:
            continue
        price = float(entry["usd"])
        if price <= 0:
            continue
        chg_pct = float(entry.get("usd_24h_change") or 0.0)
        denom = 1.0 + (chg_pct / 100.0)
        prev_close = price / denom if denom > 1e-6 else price
        last_ts = entry.get("last_updated_at")
        qts = (
            datetime.fromtimestamp(float(last_ts), tz=timezone.utc)
            if last_ts
            else datetime.now(timezone.utc)
        )
        decimals = 4 if price < 10 else 2
        price_r = round(price, decimals)
        prev_r = round(prev_close, decimals)
        results[cid] = {
            "price": price_r,
            "previous_close": prev_r,
            "change": round(price_r - prev_r, decimals),
            "change_pct": round(chg_pct, 2),
            "timestamp": qts,
            "provider": f"CoinGecko ({cid})",
        }
    return results


def _fetch_mfapi_latest_batch(
    scheme_map: Dict[str, str], db_prev_map: Dict[str, Tuple[Optional[str], Optional[float]]]
) -> Dict[str, Dict[str, Any]]:
    """
    Fetches latest daily NAV for each Mutual Fund scheme from mfapi.in/mf/{code}/latest.
    scheme_map: {asset_symbol: scheme_code}
    """
    results: Dict[str, Dict[str, Any]] = {}
    if not scheme_map:
        return results

    with httpx.Client(timeout=8.0) as client:
        for sym, code in scheme_map.items():
            try:
                resp = client.get(f"https://api.mfapi.in/mf/{code}/latest")
                if resp.status_code != 200:
                    continue
                rows = resp.json().get("data", [])
                if not rows:
                    continue
                latest = rows[0]
                nav = round(float(latest["nav"]), 2)
                dt_iso = datetime.strptime(latest["date"], "%d-%m-%Y").strftime("%Y-%m-%d")
                nav_ts = datetime.strptime(dt_iso, "%Y-%m-%d").replace(
                    hour=16, minute=0, tzinfo=IST_TZ
                ).astimezone(timezone.utc)

                last_db_date, prev_db_price = db_prev_map.get(sym, (None, None))
                if prev_db_price and prev_db_price > 0 and last_db_date != dt_iso:
                    prev_nav = float(prev_db_price)
                elif len(rows) > 1:
                    prev_nav = float(rows[1]["nav"])
                else:
                    prev_nav = nav

                chg = round(nav - prev_nav, 2)
                chg_pct = round(((nav - prev_nav) / max(prev_nav, 1e-8)) * 100.0, 2)
                results[sym] = {
                    "price": nav,
                    "previous_close": round(prev_nav, 2),
                    "change": chg,
                    "change_pct": chg_pct,
                    "timestamp": nav_ts,
                    "provider": f"mfapi.in (AMFI #{code})",
                }
            except Exception as exc:
                logger.warning(f"mfapi.in latest fetch failed for {sym} ({code}): {exc}")

    return results


def _db_fallback_quote_data(asset: Asset, db: Session) -> Dict[str, Any]:
    """Builds quote metadata strictly from DB (last stored real price or synthetic demo)."""
    last_two = (
        db.query(HistoricalPrice)
        .filter(HistoricalPrice.symbol == asset.symbol)
        .order_by(HistoricalPrice.date.desc())
        .limit(2)
        .all()
    )
    price = float(asset.current_price)
    prev_close = float(last_two[1].close_price) if len(last_two) >= 2 else price
    decimals = 4 if price < 10 else 2
    price_r = round(price, decimals)
    prev_r = round(prev_close, decimals)
    chg = round(price_r - prev_r, decimals)
    chg_pct = (
        round(((price - prev_close) / max(prev_close, 1e-8)) * 100.0, 2)
        if len(last_two) >= 2
        else float(asset.change_24h_pct or 0.0)
    )

    ts = None
    if last_two:
        try:
            d = datetime.strptime(last_two[0].date, "%Y-%m-%d").date()
            if asset.category == "Indian Stocks" or asset.symbol == "GOLD_BEES" or asset.category == "Mutual Funds":
                ts = datetime.combine(d, time(15, 30), tzinfo=IST_TZ).astimezone(timezone.utc)
            elif asset.category == "US Stocks":
                ts = datetime.combine(d, time(16, 0), tzinfo=NY_TZ).astimezone(timezone.utc)
            elif asset.category == "Cryptocurrencies":
                ts = datetime.combine(d, time(23, 59), tzinfo=timezone.utc)
            else:
                ts = datetime.combine(d, time(17, 0), tzinfo=NY_TZ).astimezone(timezone.utc)
        except Exception:
            ts = None

    return {
        "price": price_r,
        "previous_close": prev_r,
        "change": chg,
        "change_pct": chg_pct,
        "timestamp": ts,
        "provider": asset.source_provider or "SQLite Cache",
    }


def _fetch_all_quotes_uncached(db: Session, now_utc: Optional[datetime] = None) -> Tuple[Dict[str, Dict[str, Any]], float]:
    now = _ensure_utc(now_utc)
    assets = db.query(Asset).all()
    asset_map = {a.symbol: a for a in assets}

    # Pre-fetch previous prices from HistoricalPrice for MF / fallback calculations
    db_mf_prev_map: Dict[str, Tuple[Optional[str], Optional[float]]] = {}
    for sym, asset in asset_map.items():
        if asset.category == "Mutual Funds":
            last_row = (
                db.query(HistoricalPrice)
                .filter(HistoricalPrice.symbol == sym)
                .order_by(HistoricalPrice.date.desc())
                .limit(2)
                .all()
            )
            if len(last_row) >= 2:
                db_mf_prev_map[sym] = (last_row[0].date, float(last_row[1].close_price))
            elif len(last_row) == 1:
                db_mf_prev_map[sym] = (last_row[0].date, float(last_row[0].close_price))

    registry = get_provider_registry()
    rt_ticks = registry.get_realtime_ticks()

    # 1. Batch yfinance tickers (Indian Stocks, US Stocks, Gold, Forex)
    yf_tickers: List[str] = []
    sym_to_yf: Dict[str, str] = {}
    cg_ids: List[str] = []
    sym_to_cg: Dict[str, str] = {}
    mf_schemes: Dict[str, str] = {}

    for sym, cfg in REAL_DATA_SOURCES.items():
        if sym not in asset_map:
            continue
        if cfg["type"] == "yfinance":
            if registry.is_realtime_connected_for(sym) and sym in rt_ticks:
                continue  # Active real-time provider tick available; avoid delayed polling
            yf_tickers.append(cfg["ticker"])
            sym_to_yf[sym] = cfg["ticker"]
        elif cfg["type"] == "gold_inr_gram":
            yf_tickers.append(cfg["gold_ticker"])
            yf_tickers.append(cfg["fx_ticker"])
        elif cfg["type"] == "crypto":
            if registry.is_realtime_connected_for(sym) and sym in rt_ticks:
                continue  # Active WebSocket tick exists; avoid polling CoinGecko/yfinance
            cg_ids.append(cfg["coingecko_id"])
            sym_to_cg[sym] = cfg["coingecko_id"]
        elif cfg["type"] == "mfapi":
            mf_schemes[sym] = cfg["scheme_code"]

    yf_quotes = _fetch_yfinance_quotes_batch(yf_tickers)
    registry.yfinance_delayed.record_batch_result(len(yf_quotes), now)

    # 2. CoinGecko polling batch for Cryptocurrencies without active WebSocket feed
    cg_quotes = _fetch_coingecko_quotes_batch(cg_ids)

    # 2b. Fallback to yfinance for any polled crypto missing from CoinGecko
    missing_crypto_yf: Dict[str, str] = {}
    for sym, cid in sym_to_cg.items():
        if cid not in cg_quotes:
            yf_t = REAL_DATA_SOURCES[sym]["yf_ticker"]
            missing_crypto_yf[sym] = yf_t
    if missing_crypto_yf:
        fallback_yf = _fetch_yfinance_quotes_batch(list(missing_crypto_yf.values()))
        for sym, yf_t in missing_crypto_yf.items():
            if yf_t in fallback_yf:
                yf_quotes[yf_t] = fallback_yf[yf_t]

    # 3. Mutual funds latest NAV
    mf_quotes = _fetch_mfapi_latest_batch(mf_schemes, db_mf_prev_map)
    if mf_quotes:
        registry.mfapi_daily.record_fetch(now)

    # Determine USD/INR spot rate from live USDINR -> last real USDINR -> DB USDINR
    usdinr_raw = yf_quotes.get("INR=X")
    if usdinr_raw and usdinr_raw.get("price", 0) > 0:
        usdinr_rate = float(usdinr_raw["price"])
    elif "USDINR" in _LAST_REAL_QUOTES:
        usdinr_rate = float(_LAST_REAL_QUOTES["USDINR"]["price"])
    elif "USDINR" in asset_map:
        usdinr_rate = float(asset_map["USDINR"].current_price)
    else:
        usdinr_rate = 84.20

    raw_by_symbol: Dict[str, Dict[str, Any]] = {}
    for sym, ticker in sym_to_yf.items():
        if ticker in yf_quotes:
            raw_by_symbol[sym] = yf_quotes[ticker]

    # Gold 24K benchmark INR/gram derived from GC=F * INR=X / 31.1034768
    if "GOLD_SGB" in asset_map:
        gc_q = yf_quotes.get("GC=F")
        fx_q = yf_quotes.get("INR=X")
        if gc_q and fx_q:
            gold_inr = round((gc_q["price"] * fx_q["price"]) / GOLD_TROY_OZ_TO_GRAMS, 2)
            prev_gold_inr = round(
                (gc_q["previous_close"] * fx_q["previous_close"]) / GOLD_TROY_OZ_TO_GRAMS, 2
            )
            g_chg = round(gold_inr - prev_gold_inr, 2)
            g_chg_pct = round(((gold_inr - prev_gold_inr) / max(prev_gold_inr, 1e-8)) * 100.0, 2)
            ts_candidates = [t for t in (gc_q.get("timestamp"), fx_q.get("timestamp")) if t is not None]
            raw_by_symbol["GOLD_SGB"] = {
                "price": gold_inr,
                "previous_close": prev_gold_inr,
                "change": g_chg,
                "change_pct": g_chg_pct,
                "timestamp": min(ts_candidates) if ts_candidates else now,
                "provider": "yfinance (GC=F × INR=X / 31.1035g)",
            }

    for sym, cid in sym_to_cg.items():
        if cid in cg_quotes:
            raw_by_symbol[sym] = cg_quotes[cid]
        else:
            yf_t = REAL_DATA_SOURCES[sym]["yf_ticker"]
            if yf_t in yf_quotes:
                raw_by_symbol[sym] = yf_quotes[yf_t]

    for sym, mf_q in mf_quotes.items():
        raw_by_symbol[sym] = mf_q

    quotes_out: Dict[str, Dict[str, Any]] = {}
    for sym, asset in asset_map.items():
        with _CACHE_LOCK:
            _ASSET_META_CACHE[sym] = {
                "name": asset.name,
                "category": asset.category,
                "currency": asset.currency,
                "market_calendar": asset.market_calendar,
                "source_provider": asset.source_provider,
            }

        live = raw_by_symbol.get(sym)
        if live is not None:
            effective_source = "real"
            q_data = live
            _LAST_REAL_QUOTES[sym] = dict(live)
        elif sym in _LAST_REAL_QUOTES:
            # Keep last real price with its original timestamp
            effective_source = "real"
            q_data = _LAST_REAL_QUOTES[sym]
        else:
            effective_source = (asset.data_source or "synthetic").lower()
            q_data = _db_fallback_quote_data(asset, db)

        is_realtime = bool(q_data.get("is_realtime", False))
        is_delayed_src = (asset.category != "Mutual Funds") and (effective_source == "real") and (not is_realtime)
        fx_rate, price_in_inr = convert_usd_to_inr(q_data["price"], asset.currency, usdinr_rate)
        q_ts: Optional[datetime] = q_data.get("timestamp")
        freshness = compute_freshness_label(
            category=asset.category,
            symbol=sym,
            data_source=effective_source,
            quote_timestamp=q_ts,
            now_utc=now,
            is_delayed_source=is_delayed_src,
        )
        market_open = is_market_open(asset.category, sym, now)
        animate = (asset.category != "Mutual Funds") and (effective_source == "real")
        source_type = (
            "synthetic"
            if effective_source != "real"
            else "daily_nav"
            if asset.category == "Mutual Funds"
            else "websocket"
            if is_realtime
            else "delayed_polling"
        )

        quotes_out[sym] = {
            "symbol": sym,
            "name": asset.name,
            "category": asset.category,
            "price": q_data["price"],
            "previous_close": q_data["previous_close"],
            "change": q_data["change"],
            "change_pct": q_data["change_pct"],
            "currency": asset.currency,
            "fx_rate_to_inr": fx_rate,
            "price_in_inr": price_in_inr,
            "timestamp": _ensure_utc(q_ts).isoformat() if q_ts is not None else None,
            "freshness": freshness,
            "market_open": market_open,
            "market_calendar": asset.market_calendar,
            "data_source": effective_source,
            "provider": q_data.get("provider", asset.source_provider),
            "animate": animate,
            "is_realtime": is_realtime,
            "source_type": source_type,
        }

    return quotes_out, round(usdinr_rate, 4)


def get_cached_fx_rate() -> float:
    with _CACHE_LOCK:
        return float(_BATCH_CACHE.get("fx_rate_usd_inr") or 84.20)


def build_realtime_quote_for_symbol(
    sym: str,
    tick_data: Dict[str, Any],
    usdinr_rate: Optional[float] = None,
    asset_meta: Optional[Dict[str, Any]] = None,
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Builds a full Assetra quote object from an uncached WebSocket tick."""
    now = _ensure_utc(now_utc)
    symbol = sym.upper()
    with _CACHE_LOCK:
        meta = asset_meta or _ASSET_META_CACHE.get(symbol) or {
            "name": f"{symbol}",
            "category": "Cryptocurrencies",
            "currency": "USD",
            "market_calendar": "Crypto 24/7 (365d)",
        }
        fx_base = float(usdinr_rate if usdinr_rate is not None else (_BATCH_CACHE.get("fx_rate_usd_inr") or 84.20))
        _LAST_REAL_QUOTES[symbol] = dict(tick_data)

    fx_rate, price_in_inr = convert_usd_to_inr(tick_data["price"], meta["currency"], fx_base)
    q_ts: Optional[datetime] = tick_data.get("timestamp")
    freshness = compute_freshness_label(
        category=meta["category"],
        symbol=symbol,
        data_source="real",
        quote_timestamp=q_ts,
        now_utc=now,
        is_delayed_source=False,
    )
    return {
        "symbol": symbol,
        "name": meta["name"],
        "category": meta["category"],
        "price": tick_data["price"],
        "previous_close": tick_data["previous_close"],
        "change": tick_data["change"],
        "change_pct": tick_data["change_pct"],
        "currency": meta["currency"],
        "fx_rate_to_inr": fx_rate,
        "price_in_inr": price_in_inr,
        "timestamp": _ensure_utc(q_ts).isoformat() if q_ts is not None else now.isoformat(),
        "freshness": freshness,
        "market_open": is_market_open(meta["category"], symbol, now),
        "market_calendar": meta["market_calendar"],
        "data_source": "real",
        "provider": tick_data.get("provider", "Coinbase WebSocket"),
        "animate": True,
        "is_realtime": True,
        "source_type": "websocket",
    }


def get_live_quotes(
    db: Session,
    symbols: Optional[List[str]] = None,
    force_refresh: bool = False,
    cache_ttl: int = DEFAULT_CACHE_TTL_SECONDS,
    now_utc: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Returns batch quotes:
    - Real-time WebSocket quotes (BTC, ETH, SOL when WS has ticks) NEVER use the 30s cache.
    - Delayed REST sources (yfinance, mfapi.in, CoinGecko fallback) reuse the 15-60s cache
      to avoid rate limits, re-evaluating freshness against `now_utc`.
    """
    ttl = clamp_cache_ttl(cache_ttl)
    now = _ensure_utc(now_utc)
    now_mono = pytime.monotonic()
    requested = [s.strip().upper() for s in symbols if s and s.strip()] if symbols else None

    registry = get_provider_registry()
    rt_ticks = registry.get_realtime_ticks()

    # Check if caller requested ONLY real-time provider symbols and all of them have live ticks
    only_realtime_requested = bool(
        requested
        and not force_refresh
        and rt_ticks
        and all(s in rt_ticks for s in requested)
        and all(s in _ASSET_META_CACHE for s in requested)
    )

    all_quotes: Dict[str, Dict[str, Any]] = {}
    delayed_cache_hit = False

    if only_realtime_requested:
        fx_rate = get_cached_fx_rate()
        fetched_at = now.isoformat()
        for sym in requested:
            all_quotes[sym] = build_realtime_quote_for_symbol(
                sym, rt_ticks[sym], usdinr_rate=fx_rate, now_utc=now
            )
    else:
        with _CACHE_LOCK:
            cache_valid = (
                not force_refresh
                and bool(_BATCH_CACHE["quotes"])
                and (now_mono - _BATCH_CACHE["monotonic_ts"]) < ttl
            )

            if cache_valid:
                cached_quotes = _BATCH_CACHE["quotes"]
                fx_rate = _BATCH_CACHE["fx_rate_usd_inr"]
                fetched_at = _BATCH_CACHE["fetched_at"]
                for sym, q in cached_quotes.items():
                    q_copy = dict(q)
                    ts_dt = datetime.fromisoformat(q_copy["timestamp"]) if q_copy.get("timestamp") else None
                    is_delayed_src = (
                        q_copy["category"] != "Mutual Funds"
                        and q_copy["data_source"] == "real"
                        and not q_copy.get("is_realtime", False)
                    )
                    q_copy["freshness"] = compute_freshness_label(
                        category=q_copy["category"],
                        symbol=sym,
                        data_source=q_copy["data_source"],
                        quote_timestamp=ts_dt,
                        now_utc=now,
                        is_delayed_source=is_delayed_src,
                    )
                    q_copy["market_open"] = is_market_open(q_copy["category"], sym, now)
                    all_quotes[sym] = q_copy
                delayed_cache_hit = True
            else:
                all_quotes, fx_rate = _fetch_all_quotes_uncached(db, now_utc=now)
                fetched_at = now.isoformat()
                _BATCH_CACHE["monotonic_ts"] = now_mono
                _BATCH_CACHE["fetched_at"] = fetched_at
                _BATCH_CACHE["quotes"] = all_quotes
                _BATCH_CACHE["fx_rate_usd_inr"] = fx_rate
                delayed_cache_hit = False

        # Overlay latest uncached real-time provider ticks on top (0s cache!)
        if rt_ticks:
            for sym, tick_data in rt_ticks.items():
                if sym in all_quotes or sym in _ASSET_META_CACHE:
                    tick_ts = tick_data.get("timestamp")
                    existing_ts_str = all_quotes.get(sym, {}).get("timestamp")
                    existing_ts = datetime.fromisoformat(existing_ts_str) if existing_ts_str else None
                    if registry.is_realtime_connected_for(sym) or existing_ts is None or (tick_ts and tick_ts >= existing_ts):
                        all_quotes[sym] = build_realtime_quote_for_symbol(
                            sym, tick_data, usdinr_rate=fx_rate, now_utc=now
                        )

    if requested:
        filtered = {s: all_quotes[s] for s in requested if s in all_quotes}
    else:
        filtered = all_quotes

    realtime_syms = [s for s, q in filtered.items() if q.get("is_realtime")]
    # Report cache_hit=False if requested symbols are served from real-time uncached WebSocket ticks
    effective_cache_hit = bool(
        delayed_cache_hit and (not requested or not all(s in realtime_syms for s in requested))
    )

    return {
        "quotes": filtered,
        "fx_rate_usd_inr": fx_rate,
        "fetched_at": fetched_at,
        "cache_hit": effective_cache_hit,
        "delayed_cache_hit": delayed_cache_hit,
        "realtime_symbols": realtime_syms,
        "cache_ttl_seconds": 0 if (requested and all(s in realtime_syms for s in requested)) else ttl,
        "disclaimer": LIVE_QUOTES_DISCLAIMER,
    }
