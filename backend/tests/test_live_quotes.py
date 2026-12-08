import os
import sys
import json
import asyncio
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import httpx

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.database import SessionLocal
from app.main import app, on_startup
from app.models import Asset
from app.services import chart_data, crypto_ws, live_quotes, price_providers

on_startup()

IST = ZoneInfo("Asia/Kolkata")
NY = ZoneInfo("America/New_York")


def _req(method: str, path: str, **kwargs) -> httpx.Response:
    async def _do():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            return await ac.request(method, path, **kwargs)

    return asyncio.run(_do())


def test_01_freshness_labels():
    """Verify Live (<5s real-time), Delayed (>=5s or delayed source), Market closed, Demo, and NAV updated daily."""
    # Monday 11:00 IST (05:30 UTC) -> NSE/BSE is OPEN
    nse_open_utc = datetime(2026, 12, 7, 11, 0, tzinfo=IST).astimezone(timezone.utc)
    # Monday 18:00 IST -> NSE/BSE is CLOSED
    nse_closed_utc = datetime(2026, 12, 7, 18, 0, tzinfo=IST).astimezone(timezone.utc)

    assert (
        live_quotes.compute_freshness_label(
            "Indian Stocks", "RELIANCE", "real", nse_open_utc - timedelta(seconds=2), nse_open_utc
        )
        == "Live"
    )
    assert (
        live_quotes.compute_freshness_label(
            "Indian Stocks", "RELIANCE", "real", nse_open_utc - timedelta(seconds=6), nse_open_utc
        )
        == "Delayed"
    )
    assert (
        live_quotes.compute_freshness_label(
            "Indian Stocks",
            "RELIANCE",
            "real",
            nse_open_utc - timedelta(seconds=1),
            nse_open_utc,
            is_delayed_source=True,
        )
        == "Delayed"
    )
    assert (
        live_quotes.compute_freshness_label(
            "Indian Stocks", "RELIANCE", "real", None, nse_open_utc
        )
        == "Delayed"
    )
    assert (
        live_quotes.compute_freshness_label(
            "Indian Stocks", "RELIANCE", "real", nse_closed_utc - timedelta(seconds=2), nse_closed_utc
        )
        == "Market closed"
    )
    assert (
        live_quotes.compute_freshness_label(
            "Indian Stocks", "RELIANCE", "synthetic", nse_open_utc, nse_open_utc
        )
        == "Demo"
    )
    assert (
        live_quotes.compute_freshness_label(
            "Mutual Funds", "NIFTY50_INDEX", "real", nse_open_utc - timedelta(hours=12), nse_open_utc
        )
        == "NAV updated daily"
    )


def test_02_market_hours_calendars():
    """Verify NSE/BSE, NASDAQ/NYSE, Forex 24x5, and Crypto 24x7 market-hour rules."""
    # Monday Dec 7, 2026
    mon_ist_10am = datetime(2026, 12, 7, 10, 0, tzinfo=IST).astimezone(timezone.utc)
    mon_ist_4pm = datetime(2026, 12, 7, 16, 0, tzinfo=IST).astimezone(timezone.utc)
    assert live_quotes.is_market_open("Indian Stocks", "RELIANCE", mon_ist_10am) is True
    assert live_quotes.is_market_open("Indian Stocks", "RELIANCE", mon_ist_4pm) is False
    assert live_quotes.is_market_open("Gold", "GOLD_BEES", mon_ist_10am) is True
    assert live_quotes.is_market_open("Gold", "GOLD_BEES", mon_ist_4pm) is False

    # NASDAQ: Mon 11:00 ET open, Mon 17:00 ET closed
    mon_ny_11am = datetime(2026, 12, 7, 11, 0, tzinfo=NY).astimezone(timezone.utc)
    mon_ny_5pm = datetime(2026, 12, 7, 17, 0, tzinfo=NY).astimezone(timezone.utc)
    assert live_quotes.is_market_open("US Stocks", "AAPL", mon_ny_11am) is True
    assert live_quotes.is_market_open("US Stocks", "AAPL", mon_ny_5pm) is False

    # Forex 24x5: Sun 18:00 ET open, Sun 15:00 ET closed, Fri 18:00 ET closed, Sat closed
    sun_ny_6pm = datetime(2026, 12, 6, 18, 0, tzinfo=NY).astimezone(timezone.utc)
    sun_ny_3pm = datetime(2026, 12, 6, 15, 0, tzinfo=NY).astimezone(timezone.utc)
    fri_ny_6pm = datetime(2026, 12, 4, 18, 0, tzinfo=NY).astimezone(timezone.utc)
    sat_utc = datetime(2026, 12, 5, 12, 0, tzinfo=timezone.utc)
    assert live_quotes.is_market_open("Forex", "USDINR", sun_ny_6pm) is True
    assert live_quotes.is_market_open("Forex", "USDINR", sun_ny_3pm) is False
    assert live_quotes.is_market_open("Forex", "USDINR", fri_ny_6pm) is False
    assert live_quotes.is_market_open("Forex", "USDINR", sat_utc) is False

    # Crypto 24x7 always open
    assert live_quotes.is_market_open("Cryptocurrencies", "BTC", sat_utc) is True
    assert live_quotes.is_market_open("Cryptocurrencies", "BTC", sun_ny_3pm) is True


def test_03_batch_caching_and_ttl_re_evaluation(monkeypatch):
    """Batch fetch executes once per TTL window and freshness re-evaluates against clock on cache hits."""
    live_quotes.clear_quote_cache(clear_last_real=True)
    calls = {"yf": 0, "cg": 0, "mf": 0}
    t0 = datetime(2026, 12, 7, 11, 0, tzinfo=IST).astimezone(timezone.utc)

    def fake_yf(tickers):
        calls["yf"] += 1
        return {
            "RELIANCE.NS": {
                "price": 1350.0,
                "previous_close": 1340.0,
                "change": 10.0,
                "change_pct": 0.75,
                "timestamp": t0 - timedelta(seconds=10),
                "provider": "yfinance (RELIANCE.NS)",
            },
            "INR=X": {
                "price": 90.0,
                "previous_close": 89.5,
                "change": 0.5,
                "change_pct": 0.56,
                "timestamp": t0 - timedelta(seconds=10),
                "provider": "yfinance (INR=X)",
            },
        }

    def fake_cg(ids):
        calls["cg"] += 1
        return {
            cid: {
                "price": 50000.0 if cid == "bitcoin" else 3000.0,
                "previous_close": 49000.0 if cid == "bitcoin" else 2900.0,
                "change": 1000.0 if cid == "bitcoin" else 100.0,
                "change_pct": 2.04 if cid == "bitcoin" else 3.45,
                "timestamp": t0 - timedelta(seconds=10),
                "provider": f"CoinGecko ({cid})",
            }
            for cid in ids
        }

    def fake_mf(schemes, db_prev_map):
        calls["mf"] += 1
        return {}

    monkeypatch.setattr(live_quotes, "_fetch_yfinance_quotes_batch", fake_yf)
    monkeypatch.setattr(live_quotes, "_fetch_coingecko_quotes_batch", fake_cg)
    monkeypatch.setattr(live_quotes, "_fetch_mfapi_latest_batch", fake_mf)

    db = SessionLocal()
    try:
        res1 = live_quotes.get_live_quotes(db, symbols=["RELIANCE", "BTC"], cache_ttl=30, now_utc=t0)
        assert res1["cache_hit"] is False
        assert calls == {"yf": 1, "cg": 1, "mf": 1}
        assert res1["quotes"]["BTC"]["freshness"] == "Delayed"
        assert res1["quotes"]["RELIANCE"]["freshness"] == "Delayed"

        # Within TTL -> delayed cache hit, 0 extra provider calls
        res2 = live_quotes.get_live_quotes(
            db, symbols=["RELIANCE", "BTC"], cache_ttl=30, now_utc=t0 + timedelta(seconds=15)
        )
        assert res2["cache_hit"] is True
        assert calls == {"yf": 1, "cg": 1, "mf": 1}
        assert res2["quotes"]["BTC"]["freshness"] == "Delayed"

        # force_refresh bypasses TTL
        res3 = live_quotes.get_live_quotes(
            db, symbols=["RELIANCE", "BTC"], force_refresh=True, cache_ttl=30, now_utc=t0
        )
        assert res3["cache_hit"] is False
        assert calls == {"yf": 2, "cg": 2, "mf": 2}
    finally:
        db.close()
        live_quotes.clear_quote_cache(clear_last_real=True)


def test_04_usd_to_inr_conversion_and_gold_benchmark(monkeypatch):
    """Verify USD->INR conversion using live USDINR, Gold 24K derivation, and non-animating MF NAV."""
    live_quotes.clear_quote_cache(clear_last_real=True)
    assert live_quotes.convert_usd_to_inr(100.0, "USD", 85.5) == (85.5, 8550.0)
    assert live_quotes.convert_usd_to_inr(500.0, "INR", 85.5) == (1.0, 500.0)

    # Monday 10:30 NY ET (US Stocks + Forex open)
    t_open = datetime(2026, 12, 7, 10, 30, tzinfo=NY).astimezone(timezone.utc)

    def fake_yf(tickers):
        return {
            "AAPL": {
                "price": 200.0,
                "previous_close": 195.0,
                "change": 5.0,
                "change_pct": 2.56,
                "timestamp": t_open - timedelta(seconds=15),
                "provider": "yfinance (AAPL)",
            },
            "INR=X": {
                "price": 85.0,
                "previous_close": 84.0,
                "change": 1.0,
                "change_pct": 1.19,
                "timestamp": t_open - timedelta(seconds=15),
                "provider": "yfinance (INR=X)",
            },
            "GC=F": {
                "price": 3110.34768,  # exact multiple of 31.1034768 -> 100 * 85 = 8500 INR/g
                "previous_close": 3110.34768,
                "change": 0.0,
                "change_pct": 0.0,
                "timestamp": t_open - timedelta(seconds=15),
                "provider": "yfinance (GC=F)",
            },
        }

    def fake_mf(schemes, db_prev_map):
        return {
            "NIFTY50_INDEX": {
                "price": 185.50,
                "previous_close": 184.00,
                "change": 1.50,
                "change_pct": 0.82,
                "timestamp": t_open - timedelta(hours=4),
                "provider": "mfapi.in (AMFI #120716)",
            }
        }

    monkeypatch.setattr(live_quotes, "_fetch_yfinance_quotes_batch", fake_yf)
    monkeypatch.setattr(live_quotes, "_fetch_coingecko_quotes_batch", lambda ids: {})
    monkeypatch.setattr(live_quotes, "_fetch_mfapi_latest_batch", fake_mf)

    db = SessionLocal()
    try:
        res = live_quotes.get_live_quotes(
            db, symbols=["AAPL", "GOLD_SGB", "NIFTY50_INDEX"], now_utc=t_open
        )
        assert res["fx_rate_usd_inr"] == 85.0
        aapl = res["quotes"]["AAPL"]
        assert aapl["currency"] == "USD"
        assert aapl["fx_rate_to_inr"] == 85.0
        assert aapl["price_in_inr"] == 17000.0
        assert aapl["freshness"] == "Delayed"
        assert aapl["animate"] is True

        gold = res["quotes"]["GOLD_SGB"]
        assert gold["price"] == 8500.0
        assert gold["currency"] == "INR"

        mf = res["quotes"]["NIFTY50_INDEX"]
        assert mf["freshness"] == "NAV updated daily"
        assert mf["animate"] is False
    finally:
        db.close()
        live_quotes.clear_quote_cache(clear_last_real=True)


def test_05_crypto_coingecko_primary_yfinance_fallback_and_last_real_preserved(monkeypatch):
    """CoinGecko primary for crypto; yfinance fallback for missing coins; outage preserves last real timestamp & price."""
    live_quotes.clear_quote_cache(clear_last_real=True)
    t1 = datetime(2026, 12, 7, 12, 0, tzinfo=timezone.utc)

    def fake_cg(ids):
        # Returns BTC only, omits ETH -> triggers yfinance fallback for ETH-USD
        return {
            "bitcoin": {
                "price": 68500.0,
                "previous_close": 67500.0,
                "change": 1000.0,
                "change_pct": 1.48,
                "timestamp": t1 - timedelta(seconds=10),
                "provider": "CoinGecko (bitcoin)",
            }
        }

    def fake_yf(tickers):
        out = {}
        if "ETH-USD" in tickers:
            out["ETH-USD"] = {
                "price": 3200.0,
                "previous_close": 3100.0,
                "change": 100.0,
                "change_pct": 3.23,
                "timestamp": t1 - timedelta(seconds=20),
                "provider": "yfinance (ETH-USD)",
            }
        if "INR=X" in tickers:
            out["INR=X"] = {
                "price": 85.0,
                "previous_close": 85.0,
                "change": 0.0,
                "change_pct": 0.0,
                "timestamp": t1 - timedelta(seconds=10),
                "provider": "yfinance (INR=X)",
            }
        return out

    monkeypatch.setattr(live_quotes, "_fetch_coingecko_quotes_batch", fake_cg)
    monkeypatch.setattr(live_quotes, "_fetch_yfinance_quotes_batch", fake_yf)
    monkeypatch.setattr(live_quotes, "_fetch_mfapi_latest_batch", lambda s, m: {})

    db = SessionLocal()
    try:
        res1 = live_quotes.get_live_quotes(db, symbols=["BTC", "ETH"], now_utc=t1)
        assert res1["quotes"]["BTC"]["provider"] == "CoinGecko (bitcoin)"
        assert res1["quotes"]["ETH"]["provider"] == "yfinance (ETH-USD)"
        assert res1["quotes"]["BTC"]["price"] == 68500.0

        # Simulate complete provider outage 5 minutes later -> preserves 68500 & original timestamp (Delayed)
        monkeypatch.setattr(live_quotes, "_fetch_coingecko_quotes_batch", lambda ids: {})
        monkeypatch.setattr(live_quotes, "_fetch_yfinance_quotes_batch", lambda tickers: {})
        t2 = t1 + timedelta(minutes=5)
        res2 = live_quotes.get_live_quotes(
            db, symbols=["BTC"], force_refresh=True, now_utc=t2
        )
        btc2 = res2["quotes"]["BTC"]
        assert btc2["price"] == 68500.0
        assert btc2["timestamp"] == (t1 - timedelta(seconds=10)).isoformat()
        assert btc2["freshness"] == "Delayed"
    finally:
        db.close()
        live_quotes.clear_quote_cache(clear_last_real=True)


def test_06_watchlist_sqlite_and_sse_stream_stops_when_disconnected(monkeypatch):
    """Watchlist persists in SQLite; SSE stream pushes event: quotes and stops polling on disconnect."""
    live_quotes.clear_quote_cache(clear_last_real=True)
    t0 = datetime(2026, 12, 7, 11, 0, tzinfo=IST).astimezone(timezone.utc)

    monkeypatch.setattr(
        live_quotes,
        "_fetch_yfinance_quotes_batch",
        lambda tickers: {
            "RELIANCE.NS": {
                "price": 1345.0,
                "previous_close": 1340.0,
                "change": 5.0,
                "change_pct": 0.37,
                "timestamp": t0,
                "provider": "yfinance (RELIANCE.NS)",
            },
            "INR=X": {
                "price": 92.5,
                "previous_close": 92.0,
                "change": 0.5,
                "change_pct": 0.54,
                "timestamp": t0,
                "provider": "yfinance (INR=X)",
            },
        },
    )
    monkeypatch.setattr(live_quotes, "_fetch_coingecko_quotes_batch", lambda ids: {})
    monkeypatch.setattr(live_quotes, "_fetch_mfapi_latest_batch", lambda s, m: {})

    # 1. Watchlist SQLite CRUD
    r_before = _req("GET", "/api/watchlist")
    assert r_before.status_code == 200
    initial_syms = set(r_before.json()["symbols"])

    r_add = _req("POST", "/api/watchlist/NVDA")
    assert r_add.status_code == 200
    assert "NVDA" in r_add.json()["symbols"]

    if "NVDA" not in initial_syms:
        r_del = _req("DELETE", "/api/watchlist/NVDA")
        assert r_del.status_code == 200
        assert "NVDA" not in r_del.json()["symbols"]

    # 2. SSE Stream emits quotes & stops polling when disconnected (active_connections -> 0)
    r_sse = _req("GET", "/api/quotes/stream?symbols=RELIANCE&interval=10&max_events=1")
    assert r_sse.status_code == 200
    assert "text/event-stream" in r_sse.headers.get("content-type", "")
    assert "event: quotes" in r_sse.text
    data_line = next(line for line in r_sse.text.splitlines() if line.startswith("data:"))
    payload = json.loads(data_line[5:].strip())
    assert "RELIANCE" in payload["quotes"]
    assert payload["disclaimer"] == live_quotes.LIVE_QUOTES_DISCLAIMER

    r_status = _req("GET", "/api/quotes/status")
    assert r_status.status_code == 200
    assert r_status.json()["active_connections"] == 0
    assert r_status.json()["polling_active"] is False
    live_quotes.clear_quote_cache(clear_last_real=True)


def test_07_chart_ranges_1d_5m_intraday_market_closed_and_ohlc(monkeypatch):
    """1D uses 5-minute intraday session bars, returns Market closed outside hours, and provides OHLC bars."""
    chart_data.clear_chart_cache()
    day1_open = datetime(2026, 12, 4, 15, 0, tzinfo=IST).astimezone(timezone.utc)
    day2_t1 = datetime(2026, 12, 7, 10, 15, tzinfo=IST).astimezone(timezone.utc)
    day2_t2 = datetime(2026, 12, 7, 10, 20, tzinfo=IST).astimezone(timezone.utc)

    fake_5m_bars = [
        {"dt_raw": day1_open, "dt_utc": day1_open, "open": 1310.0, "high": 1315.0, "low": 1308.0, "close": 1312.0},
        {"dt_raw": day2_t1, "dt_utc": day2_t1, "open": 1330.0, "high": 1336.0, "low": 1328.0, "close": 1334.0},
        {"dt_raw": day2_t2, "dt_utc": day2_t2, "open": 1334.0, "high": 1340.0, "low": 1333.0, "close": 1338.5},
    ]

    monkeypatch.setattr(chart_data, "_fetch_yfinance_ohlc", lambda ticker, period, interval: fake_5m_bars)

    db = SessionLocal()
    try:
        reliance = db.query(Asset).filter(Asset.symbol == "RELIANCE").first()
        # Closed session (Monday 18:00 IST) -> returns latest trading session (2026-12-07) with "Market closed"
        closed_utc = datetime(2026, 12, 7, 18, 0, tzinfo=IST).astimezone(timezone.utc)
        res_closed = chart_data.get_asset_chart_series(
            reliance, db, range_key="1D", now_utc=closed_utc, bypass_cache=True
        )
        assert res_closed["range"] == "1D"
        assert res_closed["session_date"] == "2026-12-07"
        assert res_closed["market_open"] is False
        assert res_closed["freshness"] == "Market closed"
        assert len(res_closed["points"]) == 2
        pt = res_closed["points"][-1]
        assert pt["open"] == 1334.0
        assert pt["high"] == 1340.0
        assert pt["low"] == 1333.0
        assert pt["close"] == 1338.5
        assert pt["wickRange"] == [1333.0, 1340.0]

        # Open session for delayed yfinance 5m source -> remains "Delayed"
        open_utc = day2_t2 + timedelta(seconds=2)
        res_open = chart_data.get_asset_chart_series(
            reliance, db, range_key="1D", now_utc=open_utc, bypass_cache=True
        )
        assert res_open["market_open"] is True
        assert res_open["freshness"] == "Delayed"
        assert res_open["disclaimer"] == live_quotes.LIVE_QUOTES_DISCLAIMER
    finally:
        db.close()
        chart_data.clear_chart_cache()


def test_08_chart_1d_crypto_coingecko_fallback_and_mf_static(monkeypatch):
    """Crypto 1D falls back to CoinGecko; Mutual Funds return NAV updated daily & animate=False; invalid range fails 400."""
    chart_data.clear_chart_cache()
    t_btc = datetime(2026, 12, 7, 14, 0, tzinfo=timezone.utc)

    monkeypatch.setattr(chart_data, "_fetch_yfinance_ohlc", lambda ticker, period, interval: [])
    monkeypatch.setattr(
        chart_data,
        "_fetch_coingecko_1d_ohlc",
        lambda coin_id: [
            {"dt_raw": t_btc - timedelta(minutes=15), "dt_utc": t_btc - timedelta(minutes=15), "open": 46200.0, "high": 46400.0, "low": 46100.0, "close": 46350.0},
            {"dt_raw": t_btc, "dt_utc": t_btc, "open": 46350.0, "high": 46600.0, "low": 46300.0, "close": 46550.0},
        ],
    )

    r_btc = _req("GET", "/api/assets/BTC/chart?range=1D")
    assert r_btc.status_code == 200
    d_btc = r_btc.json()
    assert "CoinGecko" in d_btc["provider"]
    assert len(d_btc["points"]) == 2
    assert d_btc["animate"] is True

    r_mf = _req("GET", "/api/assets/NIFTY50_INDEX/chart?range=1M")
    assert r_mf.status_code == 200
    d_mf = r_mf.json()
    assert d_mf["freshness"] == "NAV updated daily"
    assert d_mf["animate"] is False
    assert d_mf["disclaimer"] == live_quotes.LIVE_QUOTES_DISCLAIMER

    r_bad = _req("GET", "/api/assets/RELIANCE/chart?range=2H")
    assert r_bad.status_code == 400
    chart_data.clear_chart_cache()


def test_09_websocket_realtime_uncached_and_5s_freshness(monkeypatch):
    """Mocked Coinbase WebSocket updates BTC/ETH/SOL uncached (0s TTL), ages Live->Delayed at 5s, while delayed stocks stay 30s cached."""
    live_quotes.clear_quote_cache(clear_last_real=True)
    crypto_ws.clear_realtime_crypto_state()

    tick_t0 = datetime.now(timezone.utc)
    sent_payloads = []
    yf_calls = {"count": 0}

    class FakeWebSocket:
        def __init__(self, messages):
            self._messages = list(messages)

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def send(self, data):
            sent_payloads.append(json.loads(data))

        def __aiter__(self):
            return self

        async def __anext__(self):
            if not self._messages:
                raise StopAsyncIteration
            return self._messages.pop(0)

    ws_messages = [
        json.dumps(
            {
                "type": "ticker",
                "product_id": "BTC-USD",
                "price": "91250.50",
                "open_24h": "90000.00",
                "time": tick_t0.isoformat(),
            }
        ),
        json.dumps(
            {
                "type": "ticker",
                "product_id": "ETH-USD",
                "price": "3420.15",
                "open_24h": "3350.00",
                "time": tick_t0.isoformat(),
            }
        ),
        json.dumps(
            {
                "type": "ticker",
                "product_id": "SOL-USD",
                "price": "188.40",
                "open_24h": "182.00",
                "time": tick_t0.isoformat(),
            }
        ),
    ]

    monkeypatch.setattr(crypto_ws, "ws_connect", lambda url: FakeWebSocket(ws_messages))

    def fake_yf(tickers):
        yf_calls["count"] += 1
        return {
            "RELIANCE.NS": {
                "price": 1340.0,
                "previous_close": 1335.0,
                "change": 5.0,
                "change_pct": 0.37,
                "timestamp": tick_t0,
                "provider": "yfinance (RELIANCE.NS)",
            },
            "INR=X": {
                "price": 90.0,
                "previous_close": 90.0,
                "change": 0.0,
                "change_pct": 0.0,
                "timestamp": tick_t0,
                "provider": "yfinance (INR=X)",
            },
        }

    monkeypatch.setattr(live_quotes, "_fetch_yfinance_quotes_batch", fake_yf)
    monkeypatch.setattr(live_quotes, "_fetch_coingecko_quotes_batch", lambda ids: {})
    monkeypatch.setattr(live_quotes, "_fetch_mfapi_latest_batch", lambda s, m: {})

    processed = asyncio.run(crypto_ws.run_ws_session(max_messages=3))
    assert processed == 3
    assert len(sent_payloads) == 1
    assert sent_payloads[0]["type"] == "subscribe"
    assert set(sent_payloads[0]["product_ids"]) == {"BTC-USD", "ETH-USD", "SOL-USD"}

    db = SessionLocal()
    try:
        # First mixed fetch populates asset metadata & 30s delayed cache for RELIANCE
        nse_open = datetime(2026, 12, 7, 11, 0, tzinfo=IST).astimezone(timezone.utc)
        # Re-stamp real-time ticks relative to nse_open for deterministic clock test
        tick1_iso = (nse_open - timedelta(seconds=2)).isoformat()
        crypto_ws.record_ws_tick(
            json.dumps({"type": "ticker", "product_id": "BTC-USD", "price": "91250.50", "open_24h": "90000.00", "time": tick1_iso}),
            received_utc=nse_open - timedelta(seconds=2),
        )

        res1 = live_quotes.get_live_quotes(db, symbols=["RELIANCE", "BTC"], now_utc=nse_open)
        assert yf_calls["count"] == 1
        assert res1["quotes"]["BTC"]["price"] == 91250.50
        assert res1["quotes"]["BTC"]["freshness"] == "Live"
        assert res1["quotes"]["BTC"]["is_realtime"] is True
        assert res1["quotes"]["RELIANCE"]["freshness"] == "Delayed"
        assert res1["quotes"]["RELIANCE"]["is_realtime"] is False

        # Second WebSocket tick 1s later -> BTC updates IMMEDIATELY with 0s cache (cache_hit=False), RELIANCE uses 30s cache (yf_calls stays 1!)
        tick2_iso = (nse_open - timedelta(seconds=1)).isoformat()
        crypto_ws.record_ws_tick(
            json.dumps({"type": "ticker", "product_id": "BTC-USD", "price": "91400.00", "open_24h": "90000.00", "time": tick2_iso}),
            received_utc=nse_open - timedelta(seconds=1),
        )

        res_btc_only = live_quotes.get_live_quotes(db, symbols=["BTC"], now_utc=nse_open)
        assert res_btc_only["cache_hit"] is False
        assert res_btc_only["cache_ttl_seconds"] == 0
        assert res_btc_only["quotes"]["BTC"]["price"] == 91400.00
        assert res_btc_only["quotes"]["BTC"]["freshness"] == "Live"

        res_mixed = live_quotes.get_live_quotes(db, symbols=["RELIANCE", "BTC"], now_utc=nse_open)
        assert yf_calls["count"] == 1  # Delayed stock still cached!
        assert res_mixed["delayed_cache_hit"] is True
        assert res_mixed["quotes"]["BTC"]["price"] == 91400.00

        # Honest 5-second rule: 6 seconds after last tick -> BTC flips to "Delayed"
        res_aged = live_quotes.get_live_quotes(db, symbols=["BTC"], now_utc=nse_open + timedelta(seconds=5))
        assert res_aged["quotes"]["BTC"]["freshness"] == "Delayed"
    finally:
        db.close()
        live_quotes.clear_quote_cache(clear_last_real=True)


def test_10_websocket_failure_falls_back_to_polling_and_sse_pushes_ticks(monkeypatch):
    """When WebSocket fails, falls back cleanly to REST polling; when active, SSE pushes each WS tick cleanly."""
    live_quotes.clear_quote_cache(clear_last_real=True)
    crypto_ws.clear_realtime_crypto_state()

    class FailingWS:
        async def __aenter__(self):
            raise ConnectionError("Exchange WebSocket offline")

        async def __aexit__(self, exc_type, exc, tb):
            return False

    monkeypatch.setattr(crypto_ws, "ws_connect", lambda url: FailingWS())
    monkeypatch.setattr(
        live_quotes,
        "_fetch_yfinance_quotes_batch",
        lambda tickers: {
            "INR=X": {
                "price": 90.0,
                "previous_close": 90.0,
                "change": 0.0,
                "change_pct": 0.0,
                "timestamp": datetime.now(timezone.utc) - timedelta(seconds=20),
                "provider": "yfinance (INR=X)",
            }
        },
    )
    monkeypatch.setattr(
        live_quotes,
        "_fetch_coingecko_quotes_batch",
        lambda ids: {
            "bitcoin": {
                "price": 88500.0,
                "previous_close": 87000.0,
                "change": 1500.0,
                "change_pct": 1.72,
                "timestamp": datetime.now(timezone.utc) - timedelta(seconds=15),
                "provider": "CoinGecko (bitcoin)",
            }
        },
    )
    monkeypatch.setattr(live_quotes, "_fetch_mfapi_latest_batch", lambda s, m: {})

    # 1. Verify WebSocket connection failure enters fallback_polling and REST polling works
    async def _test_ws_failure():
        sub_id, _ = crypto_ws.subscribe_ticks({"BTC"})
        await asyncio.sleep(0.15)
        st = crypto_ws.get_ws_status()
        await crypto_ws.unsubscribe_ticks(sub_id)
        return st

    ws_status = asyncio.run(_test_ws_failure())
    assert ws_status["connected"] is False
    assert ws_status["mode"] in ("fallback_polling", "connecting")

    db = SessionLocal()
    try:
        res_poll = live_quotes.get_live_quotes(db, symbols=["BTC"])
        assert res_poll["quotes"]["BTC"]["price"] == 88500.0
        assert "CoinGecko" in res_poll["quotes"]["BTC"]["provider"]
        assert res_poll["quotes"]["BTC"]["freshness"] == "Delayed"
    finally:
        db.close()

    # 2. Verify SSE stream pushes live WebSocket tick immediately after initial snapshot
    class StreamingFakeWS:
        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def send(self, data):
            return None

        def __aiter__(self):
            return self

        async def __anext__(self):
            await asyncio.sleep(0.08)
            now_iso = datetime.now(timezone.utc).isoformat()
            if not hasattr(self, "_sent_one"):
                self._sent_one = True
                return json.dumps(
                    {
                        "type": "ticker",
                        "product_id": "BTC-USD",
                        "price": "89123.45",
                        "open_24h": "87000.00",
                        "time": now_iso,
                    }
                )
            await asyncio.sleep(5)
            raise StopAsyncIteration

    monkeypatch.setattr(crypto_ws, "ws_connect", lambda url: StreamingFakeWS())

    async def _stream_two_events():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            return await ac.get("/api/quotes/stream?symbols=BTC&interval=10&max_events=2")

    r_sse = asyncio.run(_stream_two_events())
    assert r_sse.status_code == 200
    data_events = [
        json.loads(line[5:].strip())
        for line in r_sse.text.splitlines()
        if line.startswith("data:")
    ]
    assert len(data_events) == 2
    assert data_events[0]["tick_source"] == "snapshot"
    assert data_events[1]["tick_source"] == "websocket"
    assert data_events[1]["quotes"]["BTC"]["price"] == 89123.45
    assert data_events[1]["quotes"]["BTC"]["freshness"] == "Live"

    r_status = _req("GET", "/api/quotes/status")
    assert r_status.status_code == 200
    assert r_status.json()["active_connections"] == 0
    assert r_status.json()["websocket"]["active_subscribers"] == 0
    live_quotes.clear_quote_cache(clear_last_real=True)


def test_11_pluggable_providers_keys_and_fallbacks(monkeypatch):
    """Verify BasePriceProvider contract, US stocks Finnhub WS vs no-key fallback, and Forex configured vs Delayed."""
    live_quotes.clear_quote_cache(clear_last_real=True)
    registry = price_providers.get_provider_registry()

    for p in (
        registry.crypto_ws,
        registry.us_ws,
        registry.indian_broker,
        registry.forex_ws,
        registry.yfinance_delayed,
        registry.mfapi_daily,
    ):
        assert isinstance(p, price_providers.BasePriceProvider)
        for method in ("connect", "subscribe", "on_tick", "status"):
            assert callable(getattr(p, method))

    # Clear optional provider env vars -> US stocks & Forex must stay Not configured & Delayed
    for env_k in ("FINNHUB_API_KEY", "ALPACA_API_KEY", "ALPACA_SECRET_KEY", "TWELVE_DATA_API_KEY"):
        monkeypatch.delenv(env_k, raising=False)

    assert registry.us_ws.is_configured() is False
    assert registry.us_ws.status()["status"] == "Not configured"
    assert asyncio.run(registry.us_ws.connect()) is False
    assert registry.forex_ws.is_configured() is False
    assert registry.forex_ws.status()["status"] == "Not configured"

    # Mocked yfinance during NY market open -> US stocks & Forex stay "Delayed"
    ny_open = datetime(2026, 12, 7, 10, 30, tzinfo=NY).astimezone(timezone.utc)
    monkeypatch.setattr(
        live_quotes,
        "_fetch_yfinance_quotes_batch",
        lambda tickers: {
            "AAPL": {
                "price": 212.0,
                "previous_close": 210.0,
                "change": 2.0,
                "change_pct": 0.95,
                "timestamp": ny_open - timedelta(seconds=2),
                "provider": "yfinance (AAPL)",
            },
            "INR=X": {
                "price": 85.0,
                "previous_close": 85.0,
                "change": 0.0,
                "change_pct": 0.0,
                "timestamp": ny_open - timedelta(seconds=2),
                "provider": "yfinance (INR=X)",
            },
        },
    )
    monkeypatch.setattr(live_quotes, "_fetch_coingecko_quotes_batch", lambda ids: {})
    monkeypatch.setattr(live_quotes, "_fetch_mfapi_latest_batch", lambda s, m: {})

    db = SessionLocal()
    try:
        res_unconf = live_quotes.get_live_quotes(db, symbols=["AAPL", "USDINR", "NIFTY50_INDEX"], now_utc=ny_open)
        assert res_unconf["quotes"]["AAPL"]["freshness"] == "Delayed"
        assert "yfinance" in res_unconf["quotes"]["AAPL"]["provider"]
        assert res_unconf["quotes"]["USDINR"]["freshness"] == "Delayed"
        assert res_unconf["quotes"]["NIFTY50_INDEX"]["freshness"] == "NAV updated daily"
        assert res_unconf["quotes"]["NIFTY50_INDEX"]["animate"] is False

        # Enable FINNHUB_API_KEY + mocked Finnhub WS -> AAPL pushes real-time tick, never leaks key
        secret_finnhub_key = "TEST_FINNHUB_SECRET_999"
        monkeypatch.setenv("FINNHUB_API_KEY", secret_finnhub_key)

        class FakeFinnhubWS:
            async def __aenter__(self):
                return self

            async def __aexit__(self, exc_type, exc, tb):
                return False

            async def send(self, data):
                return None

            def __aiter__(self):
                return self

            async def __anext__(self):
                if not hasattr(self, "_done"):
                    self._done = True
                    return json.dumps(
                        {
                            "type": "trade",
                            "data": [{"s": "AAPL", "p": 225.75, "t": int((ny_open - timedelta(seconds=1)).timestamp() * 1000)}],
                        }
                    )
                raise StopAsyncIteration

        monkeypatch.setattr(registry.us_ws, "ws_connect", lambda url: FakeFinnhubWS())
        received_events = []
        registry.us_ws.on_tick(lambda s, d: received_events.append((s, d["price"])))
        asyncio.run(registry.us_ws.subscribe(["AAPL"]))
        connected_ok = asyncio.run(registry.us_ws.connect())
        assert connected_ok is True
        assert ("AAPL", 225.75) in received_events
        assert registry.us_ws.status()["status"] == "Connected"

        res_rt = live_quotes.get_live_quotes(db, symbols=["AAPL"], now_utc=ny_open)
        assert res_rt["quotes"]["AAPL"]["price"] == 225.75
        assert res_rt["quotes"]["AAPL"]["freshness"] == "Live"
        assert "Finnhub WebSocket" in res_rt["quotes"]["AAPL"]["provider"]

        # Providers status endpoint must NEVER leak secret keys
        r_prov = _req("GET", "/api/providers/status")
        assert r_prov.status_code == 200
        assert secret_finnhub_key not in r_prov.text
        rows_by_cls = {r["asset_class"]: r for r in r_prov.json()["providers"]}
        assert rows_by_cls["US Stocks"]["status"] == "Connected"
        assert rows_by_cls["Forex"]["status"] == "Not configured"
        assert rows_by_cls["Mutual Funds"]["freshness"] == "NAV updated daily"
    finally:
        db.close()
        live_quotes.clear_quote_cache(clear_last_real=True)


def test_12_indian_broker_daily_token_security_and_forex(monkeypatch, caplog):
    """Indian broker skeleton disabled without .env credentials, accepts daily token without exposing secrets/logs."""
    live_quotes.clear_quote_cache(clear_last_real=True)
    registry = price_providers.get_provider_registry()

    for k in ("UPSTOX_API_KEY", "UPSTOX_API_SECRET", "UPSTOX_ACCESS_TOKEN", "ANGEL_API_KEY", "ANGEL_CLIENT_CODE", "TWELVE_DATA_API_KEY"):
        monkeypatch.delenv(k, raising=False)

    # Without credentials in .env -> broker connect rejected 400 and remains Not configured
    r_fail = _req("POST", "/api/providers/broker/connect", json={"access_token": "DAILY_TOKEN_SECRET_XYZ"})
    assert r_fail.status_code == 400
    assert registry.indian_broker.status()["status"] == "Not configured"

    # Provide Upstox credentials in backend env
    secret_api_secret = "TOP_SECRET_UPSTOX_APP_SECRET_888"
    daily_token = "DAILY_BROKER_TOKEN_SECRET_777"
    monkeypatch.setenv("UPSTOX_API_KEY", "UPSTOX_KEY_123")
    monkeypatch.setenv("UPSTOX_API_SECRET", secret_api_secret)

    # Configured in env but no daily token yet -> Fallback (Delayed)
    assert registry.indian_broker.status()["status"] == "Fallback"

    with caplog.at_level("INFO"):
        r_ok = _req("POST", "/api/providers/broker/connect", json={"access_token": daily_token})
    assert r_ok.status_code == 200
    assert r_ok.json()["connected"] is True
    assert secret_api_secret not in r_ok.text
    assert daily_token not in r_ok.text
    assert secret_api_secret not in caplog.text
    assert daily_token not in caplog.text

    ist_open = datetime(2026, 12, 7, 11, 0, tzinfo=IST).astimezone(timezone.utc)
    # Seed asset metadata in cache then record real-time broker tick + Forex Twelve Data tick
    monkeypatch.setattr(live_quotes, "_fetch_yfinance_quotes_batch", lambda t: {})
    monkeypatch.setattr(live_quotes, "_fetch_coingecko_quotes_batch", lambda ids: {})
    monkeypatch.setattr(live_quotes, "_fetch_mfapi_latest_batch", lambda s, m: {})

    db = SessionLocal()
    try:
        live_quotes.get_live_quotes(db, symbols=["RELIANCE", "USDINR"], now_utc=ist_open)
        registry.indian_broker.record_tick("RELIANCE", 1399.5, previous_close=1380.0, timestamp=ist_open - timedelta(seconds=1))
        res_rel = live_quotes.get_live_quotes(db, symbols=["RELIANCE"], now_utc=ist_open)
        assert res_rel["quotes"]["RELIANCE"]["price"] == 1399.5
        assert res_rel["quotes"]["RELIANCE"]["freshness"] == "Live"
        assert "Upstox Smart Feed" in res_rel["quotes"]["RELIANCE"]["provider"]

        # Test Forex realtime when TWELVE_DATA_API_KEY configured + tick arrives
        monkeypatch.setenv("TWELVE_DATA_API_KEY", "SECRET_TD_KEY_123")
        registry.forex_ws.handle_raw_message(
            json.dumps({"event": "price", "symbol": "USD/INR", "price": 86.25, "timestamp": (ist_open - timedelta(seconds=1)).timestamp()}),
            received_utc=ist_open - timedelta(seconds=1),
        )
        res_fx = live_quotes.get_live_quotes(db, symbols=["USDINR"], now_utc=ist_open)
        assert res_fx["quotes"]["USDINR"]["price"] == 86.25
        assert res_fx["quotes"]["USDINR"]["freshness"] == "Live"
        assert "Twelve Data Forex WebSocket" in res_fx["quotes"]["USDINR"]["provider"]

        # Disconnect broker reverts Indian Stocks back to Fallback
        r_disc = _req("POST", "/api/providers/broker/disconnect")
        assert r_disc.status_code == 200
        assert registry.indian_broker.status()["status"] == "Fallback"
    finally:
        db.close()
        live_quotes.clear_quote_cache(clear_last_real=True)

    # Verify .env.example placeholders and .gitignore protection
    root_dir = os.path.abspath(os.path.join(BACKEND_DIR, ".."))
    with open(os.path.join(root_dir, ".gitignore"), "r", encoding="utf-8") as gf:
        assert ".env" in [ln.strip() for ln in gf.read().splitlines()]
    with open(os.path.join(BACKEND_DIR, ".env.example"), "r", encoding="utf-8") as ef:
        env_ex = ef.read()
    for key_name in ("FINNHUB_API_KEY=", "UPSTOX_API_KEY=", "UPSTOX_API_SECRET=", "TWELVE_DATA_API_KEY="):
        assert key_name in env_ex
        # Ensure placeholder value after '=' is empty
        line = next(ln for ln in env_ex.splitlines() if ln.startswith(key_name))
        assert line.split("=", 1)[1].strip() == ""
