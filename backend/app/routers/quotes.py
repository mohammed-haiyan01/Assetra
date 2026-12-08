import asyncio
import json
import threading
import time as pytime
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import SessionLocal, get_db
from ..models import Asset, WatchlistItem
from ..services import crypto_ws
from ..services.live_quotes import (
    DEFAULT_CACHE_TTL_SECONDS,
    LIVE_QUOTES_DISCLAIMER,
    build_realtime_quote_for_symbol,
    compute_freshness_label,
    get_cached_fx_rate,
    get_live_quotes,
    is_market_open,
)
from ..services.price_providers import get_provider_registry

router = APIRouter(prefix="/api", tags=["Live Quotes & Watchlist"])

DEFAULT_STREAM_INTERVAL_SECONDS = 15
MIN_STREAM_INTERVAL_SECONDS = 10
MAX_STREAM_INTERVAL_SECONDS = 30

_STREAM_LOCK = threading.Lock()
_ACTIVE_STREAM_CONNECTIONS = 0


def get_active_stream_connections() -> int:
    with _STREAM_LOCK:
        return _ACTIVE_STREAM_CONNECTIONS


def _parse_symbols_param(symbols: Optional[str]) -> Optional[List[str]]:
    if not symbols:
        return None
    parsed = [s.strip().upper() for s in symbols.split(",") if s.strip()]
    return parsed or None


def _fetch_quotes_in_session(symbol_list: Optional[List[str]], force_refresh: bool = False) -> dict:
    db = SessionLocal()
    try:
        return get_live_quotes(db, symbols=symbol_list, force_refresh=force_refresh)
    finally:
        db.close()


@router.get("/quotes")
def read_live_quotes(
    symbols: Optional[str] = Query(default=None, description="Comma-separated list of symbols"),
    refresh: bool = Query(default=False, description="Bypass cache and fetch fresh batch"),
    db: Session = Depends(get_db),
):
    symbol_list = _parse_symbols_param(symbols)
    return get_live_quotes(db, symbols=symbol_list, force_refresh=refresh)


@router.get("/quotes/status")
def read_quotes_stream_status():
    conns = get_active_stream_connections()
    return {
        "active_connections": conns,
        "polling_active": conns > 0,
        "cache_ttl_seconds": DEFAULT_CACHE_TTL_SECONDS,
        "delayed_cache_ttl_seconds": DEFAULT_CACHE_TTL_SECONDS,
        "realtime_cache_ttl_seconds": 0,
        "stream_interval_range_seconds": [MIN_STREAM_INTERVAL_SECONDS, MAX_STREAM_INTERVAL_SECONDS],
        "websocket": crypto_ws.get_ws_status(),
        "disclaimer": LIVE_QUOTES_DISCLAIMER,
    }


@router.get("/quotes/stream")
async def stream_live_quotes(
    request: Request,
    symbols: Optional[str] = Query(default=None, description="Comma-separated list of symbols on screen"),
    interval: int = Query(
        default=DEFAULT_STREAM_INTERVAL_SECONDS,
        ge=MIN_STREAM_INTERVAL_SECONDS,
        le=MAX_STREAM_INTERVAL_SECONDS,
        description="Delayed-source poll interval in seconds (10-30s); WebSocket ticks push immediately",
    ),
    max_events: Optional[int] = Query(
        default=None,
        ge=1,
        description="Optional cap on emitted events (for diagnostics/tests)",
    ),
):
    symbol_list = _parse_symbols_param(symbols)
    poll_interval = max(MIN_STREAM_INTERVAL_SECONDS, min(MAX_STREAM_INTERVAL_SECONDS, int(interval)))

    async def event_generator():
        global _ACTIVE_STREAM_CONNECTIONS
        with _STREAM_LOCK:
            _ACTIVE_STREAM_CONNECTIONS += 1

        sym_filter = set(symbol_list) if symbol_list else None
        sub_id, tick_queue = crypto_ws.subscribe_ticks(sym_filter)
        registry = get_provider_registry()
        loop = asyncio.get_running_loop()
        registry.attach_sse_subscriber(sub_id, sym_filter, loop, tick_queue)
        emitted = 0

        try:
            # Initial multi-asset snapshot
            if await request.is_disconnected():
                return

            payload = await asyncio.to_thread(_fetch_quotes_in_session, symbol_list, False)
            payload["tick_source"] = "snapshot"
            yield f"event: quotes\ndata: {json.dumps(payload)}\n\n"
            emitted += 1

            if max_events is not None and emitted >= max_events:
                return

            next_poll_at = pytime.monotonic() + poll_interval

            while True:
                if await request.is_disconnected():
                    break

                now_mono = pytime.monotonic()
                time_to_poll = max(0.05, next_poll_at - now_mono)
                wait_slice = min(0.5, time_to_poll)

                try:
                    sym, tick_data = await asyncio.wait_for(tick_queue.get(), timeout=wait_slice)
                    now_utc = datetime.now(timezone.utc)
                    fx_rate = get_cached_fx_rate()
                    tick_quotes = {
                        sym: build_realtime_quote_for_symbol(
                            sym, tick_data, usdinr_rate=fx_rate, now_utc=now_utc
                        )
                    }
                    # Coalesce any ticks already queued in the exact same instant
                    while not tick_queue.empty():
                        try:
                            extra_sym, extra_tick = tick_queue.get_nowait()
                            tick_quotes[extra_sym] = build_realtime_quote_for_symbol(
                                extra_sym, extra_tick, usdinr_rate=fx_rate, now_utc=now_utc
                            )
                        except asyncio.QueueEmpty:
                            break

                    ws_payload = {
                        "quotes": tick_quotes,
                        "fx_rate_usd_inr": fx_rate,
                        "fetched_at": now_utc.isoformat(),
                        "cache_hit": False,
                        "tick_source": "websocket",
                        "disclaimer": LIVE_QUOTES_DISCLAIMER,
                    }
                    yield f"event: quotes\ndata: {json.dumps(ws_payload)}\n\n"
                    emitted += 1
                    if max_events is not None and emitted >= max_events:
                        break
                except asyncio.TimeoutError:
                    if await request.is_disconnected():
                        break
                    if pytime.monotonic() >= next_poll_at:
                        poll_payload = await asyncio.to_thread(_fetch_quotes_in_session, symbol_list, False)
                        poll_payload["tick_source"] = "poll"
                        yield f"event: quotes\ndata: {json.dumps(poll_payload)}\n\n"
                        emitted += 1
                        if max_events is not None and emitted >= max_events:
                            break
                        next_poll_at = pytime.monotonic() + poll_interval
        except asyncio.CancelledError:
            raise
        finally:
            await registry.detach_sse_subscriber(sub_id)
            await crypto_ws.unsubscribe_ticks(sub_id)
            with _STREAM_LOCK:
                _ACTIVE_STREAM_CONNECTIONS = max(0, _ACTIVE_STREAM_CONNECTIONS - 1)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/watchlist")
def get_watchlist(db: Session = Depends(get_db)):
    rows = db.query(WatchlistItem).order_by(WatchlistItem.id.asc()).all()
    return {
        "symbols": [r.symbol for r in rows],
        "count": len(rows),
    }


@router.post("/watchlist/{symbol}")
def add_to_watchlist(symbol: str, db: Session = Depends(get_db)):
    sym = symbol.strip().upper()
    asset = db.query(Asset).filter(Asset.symbol == sym).first()
    if not asset:
        raise HTTPException(status_code=404, detail=f"Asset {sym} not found.")

    existing = db.query(WatchlistItem).filter(WatchlistItem.symbol == sym).first()
    if not existing:
        db.add(WatchlistItem(symbol=sym))
        db.commit()

    rows = db.query(WatchlistItem).order_by(WatchlistItem.id.asc()).all()
    return {
        "status": "added",
        "symbol": sym,
        "symbols": [r.symbol for r in rows],
        "count": len(rows),
    }


@router.delete("/watchlist/{symbol}")
def remove_from_watchlist(symbol: str, db: Session = Depends(get_db)):
    sym = symbol.strip().upper()
    existing = db.query(WatchlistItem).filter(WatchlistItem.symbol == sym).first()
    if existing:
        db.delete(existing)
        db.commit()

    rows = db.query(WatchlistItem).order_by(WatchlistItem.id.asc()).all()
    return {
        "status": "removed",
        "symbol": sym,
        "symbols": [r.symbol for r in rows],
        "count": len(rows),
    }


class BrokerConnectRequest(BaseModel):
    access_token: str


def _compute_provider_rows() -> list:
    now_utc = datetime.now(timezone.utc)
    registry = get_provider_registry()
    rt_ticks = registry.get_realtime_ticks()

    # Map category -> representative symbol & realtime provider check
    cat_samples = {
        "Cryptocurrencies": ("BTC", registry.crypto_ws.status()),
        "US Stocks": ("AAPL", registry.us_ws.status()),
        "Indian Stocks": ("RELIANCE", registry.indian_broker.status()),
        "Gold": ("GOLD_BEES", registry.indian_broker.status()),
        "Forex": ("USDINR", registry.forex_ws.status()),
        "Mutual Funds": ("NIFTY50_INDEX", registry.mfapi_daily.status()),
    }
    fresh_map = {}
    for cat, (sym, st) in cat_samples.items():
        if cat == "Mutual Funds":
            fresh_map[cat] = "NAV updated daily"
            continue
        if not is_market_open(cat, sym, now_utc):
            fresh_map[cat] = "Market closed"
            continue
        tick = rt_ticks.get(sym)
        is_rt = bool(st.get("connected") and st.get("is_realtime") and tick is not None)
        fresh_map[cat] = compute_freshness_label(
            category=cat,
            symbol=sym,
            data_source="real",
            quote_timestamp=tick.get("timestamp") if tick else None,
            now_utc=now_utc,
            is_delayed_source=not is_rt,
        )

    return registry.get_provider_summary_rows(category_freshness=fresh_map)


@router.get("/providers/status")
def read_providers_status():
    return {
        "providers": _compute_provider_rows(),
        "disclaimer": LIVE_QUOTES_DISCLAIMER,
    }


@router.post("/providers/broker/connect")
def connect_indian_broker(body: BrokerConnectRequest):
    registry = get_provider_registry()
    ok, message = registry.indian_broker.set_daily_token(body.access_token)
    if not ok:
        raise HTTPException(status_code=400, detail=message)
    return {
        "connected": True,
        "message": message,
        "providers": _compute_provider_rows(),
    }


@router.post("/providers/broker/disconnect")
def disconnect_indian_broker():
    registry = get_provider_registry()
    registry.indian_broker.disconnect_token()
    return {
        "connected": False,
        "message": "Broker daily session disconnected; reverted to delayed fallback.",
        "providers": _compute_provider_rows(),
    }
