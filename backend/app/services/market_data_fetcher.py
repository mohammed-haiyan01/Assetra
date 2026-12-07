"""
Market data fetcher trying real public sources first:
1. yfinance (Indian stocks, US stocks, Gold ETFs/futures, Forex pairs, Cryptocurrencies)
2. mfapi.in (AMFI India Mutual Fund NAV history)
3. CoinGecko (Crypto fallback)
Falls back gracefully to None when unavailable so seed_data can use labeled synthetic series.
"""

import logging
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Tuple
import httpx

logger = logging.getLogger(__name__)

# Mapping of internal Assetra symbols -> real-world source configurations
REAL_DATA_SOURCES: Dict[str, dict] = {
    # Indian Stocks (adjusted close via yfinance)
    "RELIANCE": {"type": "yfinance", "ticker": "RELIANCE.NS"},
    "TCS": {"type": "yfinance", "ticker": "TCS.NS"},
    "INFY": {"type": "yfinance", "ticker": "INFY.NS"},
    "HDFCBANK": {"type": "yfinance", "ticker": "HDFCBANK.NS"},
    # US Stocks (adjusted close via yfinance)
    "AAPL": {"type": "yfinance", "ticker": "AAPL"},
    "MSFT": {"type": "yfinance", "ticker": "MSFT"},
    "NVDA": {"type": "yfinance", "ticker": "NVDA"},
    # Gold
    "GOLD_BEES": {"type": "yfinance", "ticker": "GOLDBEES.NS"},
    "GOLD_SGB": {"type": "gold_inr_gram", "gold_ticker": "GC=F", "fx_ticker": "INR=X"},
    # Mutual Funds (AMFI daily NAV via mfapi.in)
    "NIFTY50_INDEX": {"type": "mfapi", "scheme_code": "120716"},
    "PARAG_PARIKH_FLEXI": {"type": "mfapi", "scheme_code": "122639"},
    "HDFC_MIDCAP": {"type": "mfapi", "scheme_code": "118989"},
    # Forex
    "USDINR": {"type": "yfinance", "ticker": "INR=X"},
    "EURINR": {"type": "yfinance", "ticker": "EURINR=X"},
    "GBPUSD": {"type": "yfinance", "ticker": "GBPUSD=X"},
    # Cryptocurrencies (yfinance primary, CoinGecko fallback)
    "BTC": {"type": "crypto", "yf_ticker": "BTC-USD", "coingecko_id": "bitcoin"},
    "ETH": {"type": "crypto", "yf_ticker": "ETH-USD", "coingecko_id": "ethereum"},
    "SOL": {"type": "crypto", "yf_ticker": "SOL-USD", "coingecko_id": "solana"},
}


def _rows_from_price_pairs(symbol: str, pairs: List[Tuple[str, float]], decimals: int = 2) -> List[dict]:
    records = []
    prev_p = None
    for date_str, raw_p in pairs:
        p = round(float(raw_p), decimals)
        if p <= 0:
            continue
        d_ret = round(float((p - prev_p) / max(prev_p, 1e-8)), 4) if prev_p is not None else 0.0
        records.append({
            "symbol": symbol,
            "date": date_str,
            "close_price": p,
            "daily_return": d_ret,
            "data_source": "real",
        })
        prev_p = p
    return records


def _fetch_yfinance_series(ticker: str, period: str = "5y") -> List[Tuple[str, float]]:
    import yfinance as yf
    df = yf.Ticker(ticker).history(period=period, auto_adjust=True)
    if (df is None or df.empty or "Close" not in df.columns) and period != "1y":
        df = yf.Ticker(ticker).history(period="1y", auto_adjust=True)
    if df is None or df.empty or "Close" not in df.columns:
        return []
    pairs = []
    for idx, val in df["Close"].dropna().items():
        date_str = idx.strftime("%Y-%m-%d")
        pairs.append((date_str, float(val)))
    return pairs


def _fetch_mfapi_series(scheme_code: str, days_limit: int = 1825) -> List[Tuple[str, float]]:
    url = f"https://api.mfapi.in/mf/{scheme_code}"
    resp = httpx.get(url, timeout=12.0)
    if resp.status_code != 200:
        return []
    data = resp.json().get("data", [])
    if not data:
        return []

    cutoff = (datetime.now() - timedelta(days=days_limit + 10)).strftime("%Y-%m-%d")
    pairs = []
    for row in data:
        try:
            # mfapi dates are DD-MM-YYYY
            dt = datetime.strptime(row["date"], "%d-%m-%Y").strftime("%Y-%m-%d")
            if dt >= cutoff:
                pairs.append((dt, float(row["nav"])))
        except Exception:
            continue
    pairs.sort(key=lambda x: x[0])
    return pairs


def _fetch_coingecko_series(coin_id: str, days: int = 365) -> List[Tuple[str, float]]:
    url = f"https://api.coingecko.com/api/v3/coins/{coin_id}/market_chart"
    params = {"vs_currency": "usd", "days": str(days), "interval": "daily"}
    resp = httpx.get(url, params=params, timeout=10.0)
    if resp.status_code != 200:
        return []
    prices = resp.json().get("prices", [])
    by_date: Dict[str, float] = {}
    for ts_ms, price in prices:
        dt = datetime.utcfromtimestamp(ts_ms / 1000.0).strftime("%Y-%m-%d")
        by_date[dt] = float(price)
    return sorted(by_date.items(), key=lambda x: x[0])


def fetch_real_asset_history(symbol: str) -> Optional[Tuple[List[dict], str]]:
    """
    Attempts to fetch up to 5Y historical data from real sources (falls back gracefully to shorter
    windows if a provider limits range). Returns (records, provider_name) or None if unavailable.
    """
    cfg = REAL_DATA_SOURCES.get(symbol)
    if not cfg:
        return None

    src_type = cfg["type"]
    try:
        if src_type == "yfinance":
            pairs = _fetch_yfinance_series(cfg["ticker"])
            if len(pairs) >= 30:
                decimals = 4 if pairs[-1][1] < 10 else 2
                return _rows_from_price_pairs(symbol, pairs, decimals=decimals), f"yfinance ({cfg['ticker']})"

        elif src_type == "gold_inr_gram":
            gold_pairs = dict(_fetch_yfinance_series(cfg["gold_ticker"]))
            fx_pairs = dict(_fetch_yfinance_series(cfg["fx_ticker"]))
            common_dates = sorted(set(gold_pairs.keys()) & set(fx_pairs.keys()))
            if len(common_dates) >= 30:
                # 1 troy ounce = 31.1034768 grams
                inr_gram_pairs = [
                    (d, (gold_pairs[d] * fx_pairs[d]) / 31.1034768)
                    for d in common_dates
                ]
                return _rows_from_price_pairs(symbol, inr_gram_pairs, decimals=2), "yfinance (GC=F × INR=X / 31.1035g)"

        elif src_type == "mfapi":
            pairs = _fetch_mfapi_series(cfg["scheme_code"])
            if len(pairs) >= 30:
                return _rows_from_price_pairs(symbol, pairs, decimals=2), f"mfapi.in (AMFI #{cfg['scheme_code']})"

        elif src_type == "crypto":
            try:
                pairs = _fetch_yfinance_series(cfg["yf_ticker"])
                if len(pairs) >= 30:
                    return _rows_from_price_pairs(symbol, pairs, decimals=2), f"yfinance ({cfg['yf_ticker']})"
            except Exception as e:
                logger.warning(f"yfinance crypto failed for {symbol}: {e}. Trying CoinGecko fallback...")

            pairs = _fetch_coingecko_series(cfg["coingecko_id"])
            if len(pairs) >= 30:
                return _rows_from_price_pairs(symbol, pairs, decimals=2), f"CoinGecko ({cfg['coingecko_id']})"

    except Exception as e:
        logger.warning(f"Real data fetch failed for {symbol} ({src_type}): {e}")

    return None
