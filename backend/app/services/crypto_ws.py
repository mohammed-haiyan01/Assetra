"""
Public exchange WebSocket feed for real-time Cryptocurrency quotes (BTC, ETH, SOL).

Uses Coinbase Exchange public WebSocket (`wss://ws-feed.exchange.coinbase.com`, `ticker` channel)
for native USD quotes (`BTC-USD`, `ETH-USD`, `SOL-USD`) without API keys or rate-limited polling.
Pushes each received tick immediately to subscribed SSE queues and exposes uncached real-time state.
If the WebSocket fails or disconnects, marks `fallback_polling` and falls back cleanly to REST polling
(CoinGecko / yfinance) while retrying in the background only as long as SSE clients are connected.
"""

from __future__ import annotations

import asyncio
import json
import logging
import threading
from datetime import datetime, timezone
from typing import Any, Callable, Dict, Optional, Set, Tuple

import websockets

logger = logging.getLogger(__name__)

COINBASE_WS_URL = "wss://ws-feed.exchange.coinbase.com"

PRODUCT_TO_SYMBOL: Dict[str, str] = {
    "BTC-USD": "BTC",
    "ETH-USD": "ETH",
    "SOL-USD": "SOL",
}
SYMBOL_TO_PRODUCT: Dict[str, str] = {v: k for k, v in PRODUCT_TO_SYMBOL.items()}

# Support Binance symbol mapping as well if a Binance stream payload is processed
BINANCE_TO_SYMBOL: Dict[str, str] = {
    "BTCUSDT": "BTC",
    "ETHUSDT": "ETH",
    "SOLUSDT": "SOL",
}

_STATE_LOCK = threading.Lock()
_REALTIME_TICKS: Dict[str, Dict[str, Any]] = {}
_LAST_OPEN_24H: Dict[str, float] = {}
_SUBSCRIBERS: Dict[int, Tuple[Optional[Set[str]], asyncio.AbstractEventLoop, asyncio.Queue]] = {}
_NEXT_SUB_ID = 1

_WS_STATUS: Dict[str, Any] = {
    "mode": "idle",  # 'idle' | 'connecting' | 'connected' | 'fallback_polling'
    "connected": False,
    "provider": "Coinbase WebSocket",
    "last_tick_utc": None,
    "last_error": None,
    "ticks_received": 0,
}

_RUNNER_LOCK = threading.Lock()
_RUNNER_TASK: Optional[asyncio.Task] = None
_RUNNER_LOOP: Optional[asyncio.AbstractEventLoop] = None


def ws_connect(url: str):
    """Module-level WebSocket connector hook (monkeypatchable in pytest)."""
    return websockets.connect(url, ping_interval=20, ping_timeout=20, close_timeout=5)


def clear_realtime_crypto_state() -> None:
    """Resets in-memory WebSocket ticks & status (intended for tests)."""
    with _STATE_LOCK:
        _REALTIME_TICKS.clear()
        _LAST_OPEN_24H.clear()
        _WS_STATUS.update(
            {
                "mode": "idle",
                "connected": False,
                "last_tick_utc": None,
                "last_error": None,
                "ticks_received": 0,
            }
        )


def get_ws_status() -> Dict[str, Any]:
    with _STATE_LOCK:
        lt = _WS_STATUS.get("last_tick_utc")
        return {
            "mode": _WS_STATUS["mode"],
            "connected": _WS_STATUS["connected"],
            "provider": _WS_STATUS["provider"],
            "last_tick_utc": lt.isoformat() if isinstance(lt, datetime) else None,
            "last_error": _WS_STATUS["last_error"],
            "ticks_received": _WS_STATUS["ticks_received"],
            "active_subscribers": len(_SUBSCRIBERS),
        }


def get_realtime_crypto_ticks() -> Dict[str, Dict[str, Any]]:
    """Returns shallow copies of latest real-time WebSocket crypto ticks keyed by Assetra symbol."""
    with _STATE_LOCK:
        return {sym: dict(data) for sym, data in _REALTIME_TICKS.items()}


def has_realtime_crypto_tick(symbol: str) -> bool:
    with _STATE_LOCK:
        return symbol.upper() in _REALTIME_TICKS


def _parse_exchange_timestamp(raw_ts: Any, fallback_utc: datetime) -> datetime:
    if isinstance(raw_ts, datetime):
        return raw_ts.astimezone(timezone.utc) if raw_ts.tzinfo else raw_ts.replace(tzinfo=timezone.utc)
    if isinstance(raw_ts, str) and raw_ts.strip():
        try:
            iso = raw_ts.strip().replace("Z", "+00:00")
            parsed = datetime.fromisoformat(iso)
            return parsed.astimezone(timezone.utc) if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except Exception:
            pass
    if isinstance(raw_ts, (int, float)) and raw_ts > 0:
        try:
            sec = float(raw_ts) / 1000.0 if raw_ts > 1e12 else float(raw_ts)
            return datetime.fromtimestamp(sec, tz=timezone.utc)
        except Exception:
            pass
    return fallback_utc


def parse_ws_tick_message(raw_message: str, received_utc: Optional[datetime] = None) -> Optional[Tuple[str, Dict[str, Any]]]:
    """
    Parses a Coinbase `ticker` or Binance `trade`/`miniTicker` JSON payload into
    `(symbol, quote_data)` or returns `None` for non-tick control messages.
    """
    now = received_utc or datetime.now(timezone.utc)
    try:
        msg = json.loads(raw_message)
    except Exception:
        return None

    if not isinstance(msg, dict):
        return None

    # Handle Binance combined stream wrapper {"stream": "...", "data": {...}}
    if "data" in msg and isinstance(msg["data"], dict):
        msg = msg["data"]

    sym: Optional[str] = None
    price_val: Optional[float] = None
    open_24h: Optional[float] = None
    ts: datetime = now
    provider_label = "Coinbase WebSocket"

    # Coinbase Exchange `ticker` event
    if msg.get("type") == "ticker" and msg.get("product_id") in PRODUCT_TO_SYMBOL:
        product_id = msg["product_id"]
        sym = PRODUCT_TO_SYMBOL[product_id]
        try:
            price_val = float(msg["price"])
        except (KeyError, TypeError, ValueError):
            return None
        if msg.get("open_24h") is not None:
            try:
                open_24h = float(msg["open_24h"])
            except (TypeError, ValueError):
                open_24h = None
        ts = _parse_exchange_timestamp(msg.get("time"), now)
        provider_label = f"Coinbase WebSocket ({product_id})"

    # Binance trade / miniTicker event (secondary format compatibility)
    elif msg.get("e") in ("trade", "24hrMiniTicker", "24hrTicker") and str(msg.get("s", "")).upper() in BINANCE_TO_SYMBOL:
        pair = str(msg["s"]).upper()
        sym = BINANCE_TO_SYMBOL[pair]
        raw_p = msg.get("p") if msg.get("e") == "trade" else msg.get("c")
        try:
            price_val = float(raw_p)
        except (TypeError, ValueError):
            return None
        if msg.get("o") is not None:
            try:
                open_24h = float(msg["o"])
            except (TypeError, ValueError):
                open_24h = None
        ts = _parse_exchange_timestamp(msg.get("T") or msg.get("E"), now)
        provider_label = f"Binance WebSocket ({pair})"

    if not sym or price_val is None or price_val <= 0:
        return None

    decimals = 4 if price_val < 10 else 2
    price_r = round(price_val, decimals)

    with _STATE_LOCK:
        if open_24h and open_24h > 0:
            _LAST_OPEN_24H[sym] = open_24h
        prev_open = open_24h or _LAST_OPEN_24H.get(sym)
        if not prev_open or prev_open <= 0:
            prev_existing = _REALTIME_TICKS.get(sym, {}).get("previous_close")
            prev_open = float(prev_existing) if prev_existing and prev_existing > 0 else price_r

    prev_r = round(float(prev_open), decimals)
    chg = round(price_r - prev_r, decimals)
    chg_pct = round(((price_val - prev_open) / max(prev_open, 1e-8)) * 100.0, 2)

    tick_data = {
        "price": price_r,
        "previous_close": prev_r,
        "change": chg,
        "change_pct": chg_pct,
        "timestamp": ts,
        "received_at": now,
        "provider": provider_label,
        "is_realtime": True,
    }
    return sym, tick_data


def _notify_subscribers(sym: str, tick_data: Dict[str, Any]) -> None:
    with _STATE_LOCK:
        subs = list(_SUBSCRIBERS.values())

    for sym_filter, loop, queue in subs:
        if sym_filter is not None and sym not in sym_filter:
            continue
        try:
            if not loop.is_closed():
                loop.call_soon_threadsafe(queue.put_nowait, (sym, dict(tick_data)))
        except Exception:
            pass


def record_ws_tick(raw_message: str, received_utc: Optional[datetime] = None) -> Optional[Tuple[str, Dict[str, Any]]]:
    """Parses a raw WebSocket tick, updates real-time cache, and fans out to SSE queues."""
    parsed = parse_ws_tick_message(raw_message, received_utc=received_utc)
    if not parsed:
        return None
    sym, tick_data = parsed
    with _STATE_LOCK:
        _REALTIME_TICKS[sym] = dict(tick_data)
        _WS_STATUS["connected"] = True
        _WS_STATUS["mode"] = "connected"
        _WS_STATUS["last_tick_utc"] = tick_data["timestamp"]
        _WS_STATUS["last_error"] = None
        _WS_STATUS["ticks_received"] += 1
    _notify_subscribers(sym, tick_data)
    return sym, tick_data


def _set_ws_status(mode: str, connected: bool, error: Optional[str] = None) -> None:
    with _STATE_LOCK:
        _WS_STATUS["mode"] = mode
        _WS_STATUS["connected"] = connected
        _WS_STATUS["last_error"] = error


async def run_ws_session(
    connector: Optional[Callable[[str], Any]] = None,
    url: str = COINBASE_WS_URL,
    max_messages: Optional[int] = None,
) -> int:
    """
    Runs a single exchange WebSocket session until close/error or `max_messages` processed.
    Returns number of valid price ticks received.
    """
    connect_fn = connector or ws_connect
    subscribe_msg = json.dumps(
        {
            "type": "subscribe",
            "product_ids": list(PRODUCT_TO_SYMBOL.keys()),
            "channels": ["ticker"],
        }
    )

    _set_ws_status("connecting", False, None)
    ticks_in_session = 0

    async with connect_fn(url) as ws:
        _set_ws_status("connected", True, None)
        await ws.send(subscribe_msg)
        async for raw in ws:
            res = record_ws_tick(raw if isinstance(raw, str) else raw.decode("utf-8", errors="ignore"))
            if res is not None:
                ticks_in_session += 1
                if max_messages is not None and ticks_in_session >= max_messages:
                    break

    return ticks_in_session


async def _ws_runner_loop(reconnect_delay: float = 5.0) -> None:
    """Keeps the crypto WebSocket connected while SSE clients are active; falls back cleanly on error."""
    backoff = reconnect_delay
    try:
        while True:
            with _STATE_LOCK:
                if not _SUBSCRIBERS:
                    break
            try:
                await run_ws_session(connector=ws_connect)
                backoff = reconnect_delay
                _set_ws_status("fallback_polling", False, "WebSocket stream closed")
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning(f"Crypto WebSocket unavailable, falling back to polling: {exc}")
                _set_ws_status("fallback_polling", False, str(exc))

            with _STATE_LOCK:
                if not _SUBSCRIBERS:
                    break
            await asyncio.sleep(backoff)
            backoff = min(30.0, backoff * 1.5)
    except asyncio.CancelledError:
        pass
    finally:
        with _STATE_LOCK:
            has_subs = bool(_SUBSCRIBERS)
        if not has_subs:
            _set_ws_status("idle", False, None)


def _needs_crypto_feed(symbols: Optional[Set[str]]) -> bool:
    if symbols is None:
        return True
    return any(s in SYMBOL_TO_PRODUCT for s in symbols)


def subscribe_ticks(symbols: Optional[Set[str]] = None) -> Tuple[int, asyncio.Queue]:
    """
    Registers an async SSE subscriber queue and ensures the crypto WebSocket runner
    is running on the current event loop when crypto symbols are subscribed.
    """
    global _NEXT_SUB_ID, _RUNNER_TASK, _RUNNER_LOOP
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue = asyncio.Queue(maxsize=256)
    sym_filter = {s.upper() for s in symbols} if symbols else None

    with _STATE_LOCK:
        sub_id = _NEXT_SUB_ID
        _NEXT_SUB_ID += 1
        _SUBSCRIBERS[sub_id] = (sym_filter, loop, queue)

    if _needs_crypto_feed(sym_filter):
        with _RUNNER_LOCK:
            if _RUNNER_TASK is None or _RUNNER_TASK.done() or _RUNNER_LOOP is not loop:
                _RUNNER_LOOP = loop
                _RUNNER_TASK = loop.create_task(_ws_runner_loop())

    return sub_id, queue


async def unsubscribe_ticks(sub_id: int) -> None:
    """Unregisters an SSE subscriber and cancels the WebSocket task if nobody is listening."""
    global _RUNNER_TASK, _RUNNER_LOOP
    task_to_cancel: Optional[asyncio.Task] = None

    with _STATE_LOCK:
        _SUBSCRIBERS.pop(sub_id, None)
        remaining = len(_SUBSCRIBERS)

    if remaining == 0:
        with _RUNNER_LOCK:
            if _RUNNER_TASK is not None and not _RUNNER_TASK.done():
                task_to_cancel = _RUNNER_TASK
            _RUNNER_TASK = None
            _RUNNER_LOOP = None
        _set_ws_status("idle", False, None)

    if task_to_cancel is not None:
        task_to_cancel.cancel()
        try:
            await task_to_cancel
        except asyncio.CancelledError:
            pass
        except Exception:
            pass
