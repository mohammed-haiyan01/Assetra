"""
Pluggable real-time & delayed price provider interface for Assetra.

Every market data source implements `BasePriceProvider` with:
- `connect()`
- `subscribe(symbols)`
- `on_tick(callback)`
- `status()`

Security rules:
- API keys, secrets, and daily broker tokens are read strictly from `.env` (or kept in
  backend memory when submitted via the Settings "Connect broker" endpoint).
- Secrets and tokens are NEVER logged or serialized to the frontend.
- Unconfigured optional providers (Finnhub/Alpaca US stocks, Upstox/Angel One broker,
  Forex real-time WebSocket) remain disabled and fall back cleanly to `yfinance` ("Delayed").
- Mutual funds always stay "NAV updated daily" and static.
- Zero random or simulated ticks, ever.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import threading
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Any, Callable, Dict, Iterable, List, Optional, Set, Tuple

import websockets
from dotenv import load_dotenv

from . import crypto_ws

logger = logging.getLogger(__name__)

_SERVICES_DIR = os.path.dirname(os.path.abspath(__file__))
_BACKEND_DIR = os.path.abspath(os.path.join(_SERVICES_DIR, "..", ".."))
_ROOT_DIR = os.path.abspath(os.path.join(_BACKEND_DIR, ".."))
load_dotenv(os.path.join(_BACKEND_DIR, ".env"), override=False)
load_dotenv(os.path.join(_ROOT_DIR, ".env"), override=False)

TickCallback = Callable[[str, Dict[str, Any]], None]

ASSET_CLASS_ORDER = [
    "Cryptocurrencies",
    "US Stocks",
    "Indian Stocks",
    "Gold",
    "Forex",
    "Mutual Funds",
]


def _clean_env(name: str) -> str:
    return (os.getenv(name) or "").strip()


class BasePriceProvider(ABC):
    """Unified pluggable price provider contract."""

    name: str = "Base Provider"
    asset_classes: Tuple[str, ...] = ()
    is_realtime: bool = False

    def __init__(self) -> None:
        self._tick_callbacks: List[TickCallback] = []
        self._subscribed_symbols: Set[str] = set()
        self._lock = threading.RLock()

    @abstractmethod
    async def connect(self) -> bool:
        """Establish connection (or verify readiness) without exposing secrets."""

    @abstractmethod
    async def subscribe(self, symbols: Iterable[str]) -> None:
        """Subscribe to price updates for the given Assetra symbols."""

    def on_tick(self, callback: TickCallback) -> None:
        """Register a listener invoked as `callback(symbol, tick_data)` on each tick."""
        with self._lock:
            if callback not in self._tick_callbacks:
                self._tick_callbacks.append(callback)

    def _emit_tick(self, symbol: str, tick_data: Dict[str, Any]) -> None:
        with self._lock:
            callbacks = list(self._tick_callbacks)
        for cb in callbacks:
            try:
                cb(symbol, dict(tick_data))
            except Exception as exc:
                logger.warning(f"{self.name} tick callback error: {exc}")

    @abstractmethod
    def status(self) -> Dict[str, Any]:
        """Return sanitized provider status dict (never contains credentials/secrets)."""

    async def disconnect(self) -> None:
        """Optional clean teardown when no clients are connected."""
        return None


class CoinbaseCryptoWSProvider(BasePriceProvider):
    """Real-time Coinbase Exchange WebSocket provider for BTC, ETH, SOL (no key required)."""

    name = "Coinbase WebSocket"
    asset_classes = ("Cryptocurrencies",)
    is_realtime = True
    supported_symbols = {"BTC", "ETH", "SOL"}

    def __init__(self) -> None:
        super().__init__()
        self._ws_sub_id: Optional[int] = None
        self._sub_queue: Optional[asyncio.Queue] = None

    async def connect(self) -> bool:
        # Delegates actual socket lifecycle to crypto_ws when subscribed
        return True

    async def subscribe(self, symbols: Iterable[str]) -> None:
        wanted = {s.strip().upper() for s in symbols if s and s.strip().upper() in self.supported_symbols}
        with self._lock:
            self._subscribed_symbols.update(wanted)

    def handle_raw_message(self, raw_message: str, received_utc: Optional[datetime] = None) -> Optional[Tuple[str, Dict[str, Any]]]:
        parsed = crypto_ws.record_ws_tick(raw_message, received_utc=received_utc)
        if parsed:
            self._emit_tick(parsed[0], parsed[1])
        return parsed

    def get_latest_ticks(self) -> Dict[str, Dict[str, Any]]:
        return crypto_ws.get_realtime_crypto_ticks()

    def status(self) -> Dict[str, Any]:
        ws_st = crypto_ws.get_ws_status()
        connected = bool(ws_st.get("connected"))
        if connected:
            status_label = "Connected"
            provider_label = "Coinbase WebSocket"
        else:
            status_label = "Fallback"
            provider_label = "CoinGecko / yfinance (Fallback)"

        return {
            "id": "coinbase_ws",
            "provider": provider_label,
            "realtime_provider": "Coinbase WebSocket",
            "fallback_provider": "CoinGecko / yfinance",
            "configured": True,
            "connected": connected,
            "status": status_label,
            "is_realtime": connected,
            "asset_classes": list(self.asset_classes),
            "last_tick_utc": ws_st.get("last_tick_utc"),
            "last_error": "WebSocket unavailable, using polling fallback" if ws_st.get("last_error") else None,
        }


class YFinanceDelayedProvider(BasePriceProvider):
    """Delayed batch provider via yfinance for Indian Stocks, US Stocks, Gold ETF/COMEX, and Forex."""

    name = "yfinance (Delayed)"
    asset_classes = ("Indian Stocks", "US Stocks", "Gold", "Forex")
    is_realtime = False

    def __init__(self) -> None:
        super().__init__()
        self._last_fetch_utc: Optional[datetime] = None
        self._last_error: Optional[str] = None
        self._last_count: int = 0

    async def connect(self) -> bool:
        return True

    async def subscribe(self, symbols: Iterable[str]) -> None:
        with self._lock:
            self._subscribed_symbols.update(s.strip().upper() for s in symbols if s)

    def record_batch_result(self, count: int, fetched_utc: datetime, error: Optional[str] = None) -> None:
        with self._lock:
            self._last_count = count
            self._last_fetch_utc = fetched_utc
            self._last_error = error

    def status(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "id": "yfinance_delayed",
                "provider": self.name,
                "configured": True,
                "connected": self._last_error is None,
                "status": "Fallback" if self._last_error else "Connected",
                "is_realtime": False,
                "asset_classes": list(self.asset_classes),
                "last_tick_utc": self._last_fetch_utc.isoformat() if self._last_fetch_utc else None,
                "last_error": self._last_error,
            }


class MFAPIDailyProvider(BasePriceProvider):
    """Static daily AMFI NAV provider via mfapi.in (never animated)."""

    name = "mfapi.in (AMFI Daily NAV)"
    asset_classes = ("Mutual Funds",)
    is_realtime = False

    def __init__(self) -> None:
        super().__init__()
        self._last_fetch_utc: Optional[datetime] = None

    async def connect(self) -> bool:
        return True

    async def subscribe(self, symbols: Iterable[str]) -> None:
        with self._lock:
            self._subscribed_symbols.update(s.strip().upper() for s in symbols if s)

    def record_fetch(self, fetched_utc: datetime) -> None:
        with self._lock:
            self._last_fetch_utc = fetched_utc

    def status(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "id": "mfapi_daily",
                "provider": self.name,
                "configured": True,
                "connected": True,
                "status": "Connected",
                "is_realtime": False,
                "asset_classes": list(self.asset_classes),
                "last_tick_utc": self._last_fetch_utc.isoformat() if self._last_fetch_utc else None,
                "last_error": None,
            }


class FinnhubUSWSProvider(BasePriceProvider):
    """
    Real-time US stock trades WebSocket via Finnhub (`wss://ws.finnhub.io?token=...`).
    Disabled unless `FINNHUB_API_KEY` (or Alpaca fallback `ALPACA_API_KEY` + `ALPACA_SECRET_KEY`) exists in `.env`.
    """

    name = "Finnhub WebSocket"
    asset_classes = ("US Stocks",)
    is_realtime = True
    supported_symbols = {"AAPL", "MSFT", "NVDA"}

    def __init__(self) -> None:
        super().__init__()
        self._latest_ticks: Dict[str, Dict[str, Any]] = {}
        self._prev_closes: Dict[str, float] = {}
        self._connected: bool = False
        self._in_fallback: bool = False
        self._last_tick_utc: Optional[datetime] = None
        self._last_error: Optional[str] = None
        self._ws_task: Optional[asyncio.Task] = None

    def _get_credentials(self) -> Tuple[Optional[str], str]:
        finnhub_key = _clean_env("FINNHUB_API_KEY")
        if finnhub_key:
            return finnhub_key, "Finnhub WebSocket"
        alpaca_key = _clean_env("ALPACA_API_KEY")
        alpaca_secret = _clean_env("ALPACA_SECRET_KEY")
        if alpaca_key and alpaca_secret:
            return alpaca_key, "Alpaca WebSocket"
        return None, "Finnhub WebSocket"

    def is_configured(self) -> bool:
        key, _ = self._get_credentials()
        return bool(key)

    def ws_connect(self, url: str):
        return websockets.connect(url, ping_interval=20, ping_timeout=20, close_timeout=5)

    def set_previous_close(self, symbol: str, prev_close: float) -> None:
        if prev_close and prev_close > 0:
            with self._lock:
                self._prev_closes[symbol.upper()] = float(prev_close)

    def handle_raw_message(self, raw_message: str, received_utc: Optional[datetime] = None) -> List[Tuple[str, Dict[str, Any]]]:
        """Parses a Finnhub `trade` payload or Alpaca `t` trade array into Assetra ticks."""
        now = received_utc or datetime.now(timezone.utc)
        try:
            payload = json.loads(raw_message)
        except Exception:
            return []

        trades: List[Tuple[str, float, datetime]] = []

        # Finnhub format: {"type":"trade","data":[{"s":"AAPL","p":215.4,"t":1700000000000}]}
        if isinstance(payload, dict) and payload.get("type") == "trade" and isinstance(payload.get("data"), list):
            for item in payload["data"]:
                sym = str(item.get("s", "")).upper()
                if sym in self.supported_symbols:
                    try:
                        p = float(item["p"])
                    except (KeyError, TypeError, ValueError):
                        continue
                    t_ms = item.get("t")
                    ts = (
                        datetime.fromtimestamp(float(t_ms) / 1000.0, tz=timezone.utc)
                        if isinstance(t_ms, (int, float)) and t_ms > 0
                        else now
                    )
                    if p > 0:
                        trades.append((sym, p, ts))

        # Alpaca format: [{"T":"t","S":"AAPL","p":215.4,"t":"2026-...Z"}]
        elif isinstance(payload, list):
            for item in payload:
                if isinstance(item, dict) and item.get("T") == "t":
                    sym = str(item.get("S", "")).upper()
                    if sym in self.supported_symbols:
                        try:
                            p = float(item["p"])
                        except (KeyError, TypeError, ValueError):
                            continue
                        raw_t = item.get("t")
                        ts = now
                        if isinstance(raw_t, str) and raw_t:
                            try:
                                ts = datetime.fromisoformat(raw_t.replace("Z", "+00:00")).astimezone(timezone.utc)
                            except Exception:
                                ts = now
                        if p > 0:
                            trades.append((sym, p, ts))

        emitted: List[Tuple[str, Dict[str, Any]]] = []
        _, active_provider = self._get_credentials()
        for sym, price_val, ts in trades:
            price_r = round(price_val, 2)
            with self._lock:
                prev = self._prev_closes.get(sym) or self._latest_ticks.get(sym, {}).get("previous_close") or price_r
                prev_r = round(float(prev), 2)
                chg = round(price_r - prev_r, 2)
                chg_pct = round(((price_val - prev_r) / max(prev_r, 1e-8)) * 100.0, 2)
                tick_data = {
                    "price": price_r,
                    "previous_close": prev_r,
                    "change": chg,
                    "change_pct": chg_pct,
                    "timestamp": ts,
                    "received_at": now,
                    "provider": f"{active_provider} ({sym})",
                    "is_realtime": True,
                }
                self._latest_ticks[sym] = dict(tick_data)
                self._connected = True
                self._in_fallback = False
                self._last_tick_utc = ts
                self._last_error = None
            self._emit_tick(sym, tick_data)
            emitted.append((sym, tick_data))
        return emitted

    async def connect(self) -> bool:
        key, _ = self._get_credentials()
        if not key:
            with self._lock:
                self._connected = False
                self._in_fallback = False
                self._last_error = None
            return False

        # Connect Finnhub WebSocket cleanly without ever logging key
        url = f"wss://ws.finnhub.io?token={key}"
        try:
            async with self.ws_connect(url) as ws:
                with self._lock:
                    self._connected = True
                    self._in_fallback = False
                    self._last_error = None
                    syms = sorted(self._subscribed_symbols or self.supported_symbols)
                for sym in syms:
                    await ws.send(json.dumps({"type": "subscribe", "symbol": sym}))
                async for raw in ws:
                    self.handle_raw_message(raw if isinstance(raw, str) else raw.decode("utf-8", errors="ignore"))
            return True
        except asyncio.CancelledError:
            raise
        except Exception:
            # Never log raw exception if it embeds URL query token
            with self._lock:
                self._connected = False
                self._in_fallback = True
                self._last_error = "US stocks WebSocket disconnected; falling back to yfinance"
            logger.warning("Finnhub/US stocks WebSocket unavailable; falling back to delayed yfinance.")
            return False

    async def subscribe(self, symbols: Iterable[str]) -> None:
        wanted = {s.strip().upper() for s in symbols if s and s.strip().upper() in self.supported_symbols}
        with self._lock:
            self._subscribed_symbols.update(wanted)

    def get_latest_ticks(self) -> Dict[str, Dict[str, Any]]:
        if not self.is_configured():
            return {}
        with self._lock:
            return {sym: dict(data) for sym, data in self._latest_ticks.items()}

    def clear_state(self) -> None:
        with self._lock:
            self._latest_ticks.clear()
            self._connected = False
            self._in_fallback = False
            self._last_tick_utc = None
            self._last_error = None

    def status(self) -> Dict[str, Any]:
        configured = self.is_configured()
        _, active_name = self._get_credentials()
        with self._lock:
            if not configured:
                return {
                    "id": "finnhub_us_ws",
                    "provider": "yfinance (Delayed)",
                    "realtime_provider": active_name,
                    "fallback_provider": "yfinance (Delayed)",
                    "configured": False,
                    "connected": False,
                    "status": "Not configured",
                    "is_realtime": False,
                    "asset_classes": list(self.asset_classes),
                    "last_tick_utc": None,
                    "last_error": None,
                }
            if self._connected:
                return {
                    "id": "finnhub_us_ws",
                    "provider": active_name,
                    "realtime_provider": active_name,
                    "fallback_provider": "yfinance (Delayed)",
                    "configured": True,
                    "connected": True,
                    "status": "Connected",
                    "is_realtime": True,
                    "asset_classes": list(self.asset_classes),
                    "last_tick_utc": self._last_tick_utc.isoformat() if self._last_tick_utc else None,
                    "last_error": None,
                }
            return {
                "id": "finnhub_us_ws",
                "provider": "yfinance (Delayed Fallback)",
                "realtime_provider": active_name,
                "fallback_provider": "yfinance (Delayed)",
                "configured": True,
                "connected": False,
                "status": "Fallback",
                "is_realtime": False,
                "asset_classes": list(self.asset_classes),
                "last_tick_utc": self._last_tick_utc.isoformat() if self._last_tick_utc else None,
                "last_error": self._last_error,
            }


class IndianBrokerProvider(BasePriceProvider):
    """
    Indian broker real-time skeleton (Upstox / Angel One SmartAPI) for NSE stocks and GOLD_BEES.

    Strictly disabled unless broker credentials exist in `.env` (`UPSTOX_API_KEY` + `UPSTOX_API_SECRET`,
    or `ANGEL_API_KEY` + `ANGEL_CLIENT_CODE`) AND a daily access token is connected via Settings
    ("Connect broker") or `UPSTOX_ACCESS_TOKEN`.
    Secrets & tokens are NEVER exposed to the frontend or written to logs.
    """

    name = "Upstox / Angel One SmartAPI"
    asset_classes = ("Indian Stocks", "Gold")
    is_realtime = True
    supported_symbols = {"RELIANCE", "TCS", "INFY", "HDFCBANK", "GOLD_BEES"}

    def __init__(self) -> None:
        super().__init__()
        self._daily_token: Optional[str] = None
        self._token_connected_at: Optional[datetime] = None
        self._connected: bool = False
        self._latest_ticks: Dict[str, Dict[str, Any]] = {}
        self._last_tick_utc: Optional[datetime] = None
        self._last_error: Optional[str] = None

    def _detect_broker(self) -> Tuple[bool, str]:
        if _clean_env("UPSTOX_API_KEY") and _clean_env("UPSTOX_API_SECRET"):
            return True, "Upstox Smart Feed"
        if _clean_env("ANGEL_API_KEY") and _clean_env("ANGEL_CLIENT_CODE"):
            return True, "Angel One SmartAPI"
        return False, "Upstox / Angel One SmartAPI"

    def is_configured(self) -> bool:
        ok, _ = self._detect_broker()
        return ok

    def has_daily_token(self) -> bool:
        if not self.is_configured():
            return False
        with self._lock:
            return bool(self._daily_token or _clean_env("UPSTOX_ACCESS_TOKEN") or _clean_env("ANGEL_JWT_TOKEN"))

    def set_daily_token(self, access_token: str) -> Tuple[bool, str]:
        """Validates credentials presence and activates daily token strictly in backend memory."""
        configured, broker_name = self._detect_broker()
        if not configured:
            return (
                False,
                "Broker API credentials are missing from backend .env (UPSTOX_API_KEY/UPSTOX_API_SECRET or ANGEL_API_KEY/ANGEL_CLIENT_CODE).",
            )
        token_clean = (access_token or "").strip()
        if len(token_clean) < 8:
            return False, "Daily access token appears invalid (must be at least 8 characters)."
        with self._lock:
            self._daily_token = token_clean
            self._token_connected_at = datetime.now(timezone.utc)
            self._connected = True
            self._last_error = None
        logger.info(f"Broker daily session activated for {broker_name} (token redacted).")
        return True, f"{broker_name} daily session connected."

    def disconnect_token(self) -> None:
        with self._lock:
            self._daily_token = None
            self._token_connected_at = None
            self._connected = False
            self._latest_ticks.clear()
            self._last_error = None

    async def connect(self) -> bool:
        if not self.is_configured():
            with self._lock:
                self._connected = False
            return False
        if not self.has_daily_token():
            with self._lock:
                self._connected = False
                self._last_error = "Daily broker access token not yet connected in Settings."
            return False
        with self._lock:
            self._connected = True
            self._last_error = None
        return True

    async def subscribe(self, symbols: Iterable[str]) -> None:
        wanted = {s.strip().upper() for s in symbols if s and s.strip().upper() in self.supported_symbols}
        with self._lock:
            self._subscribed_symbols.update(wanted)

    def record_tick(
        self,
        symbol: str,
        price: float,
        previous_close: Optional[float] = None,
        timestamp: Optional[datetime] = None,
    ) -> Optional[Tuple[str, Dict[str, Any]]]:
        """Processes an incoming broker tick strictly when configured & token active."""
        if not (self.is_configured() and self.has_daily_token()):
            return None
        sym = symbol.strip().upper()
        if sym not in self.supported_symbols or price <= 0:
            return None
        _, broker_name = self._detect_broker()
        ts = timestamp or datetime.now(timezone.utc)
        price_r = round(float(price), 2)
        with self._lock:
            prev = previous_close or self._latest_ticks.get(sym, {}).get("previous_close") or price_r
            prev_r = round(float(prev), 2)
            tick_data = {
                "price": price_r,
                "previous_close": prev_r,
                "change": round(price_r - prev_r, 2),
                "change_pct": round(((price_val := float(price)) - prev_r) / max(prev_r, 1e-8) * 100.0, 2),
                "timestamp": ts,
                "received_at": datetime.now(timezone.utc),
                "provider": f"{broker_name} ({sym})",
                "is_realtime": True,
            }
            self._latest_ticks[sym] = dict(tick_data)
            self._connected = True
            self._last_tick_utc = ts
            self._last_error = None
        self._emit_tick(sym, tick_data)
        return sym, tick_data

    def get_latest_ticks(self) -> Dict[str, Dict[str, Any]]:
        if not (self.is_configured() and self.has_daily_token()):
            return {}
        with self._lock:
            return {sym: dict(data) for sym, data in self._latest_ticks.items()}

    def clear_state(self) -> None:
        self.disconnect_token()
        with self._lock:
            self._last_tick_utc = None

    def status(self) -> Dict[str, Any]:
        configured, broker_name = self._detect_broker()
        has_token = self.has_daily_token()
        with self._lock:
            if not configured:
                return {
                    "id": "indian_broker",
                    "provider": "yfinance (Delayed)",
                    "realtime_provider": broker_name,
                    "fallback_provider": "yfinance (Delayed)",
                    "configured": False,
                    "connected": False,
                    "token_connected": False,
                    "status": "Not configured",
                    "is_realtime": False,
                    "asset_classes": list(self.asset_classes),
                    "last_tick_utc": None,
                    "last_error": None,
                }
            if has_token and self._connected:
                return {
                    "id": "indian_broker",
                    "provider": broker_name,
                    "realtime_provider": broker_name,
                    "fallback_provider": "yfinance (Delayed)",
                    "configured": True,
                    "connected": True,
                    "token_connected": True,
                    "status": "Connected",
                    "is_realtime": True,
                    "asset_classes": list(self.asset_classes),
                    "last_tick_utc": self._last_tick_utc.isoformat() if self._last_tick_utc else None,
                    "last_error": None,
                }
            return {
                "id": "indian_broker",
                "provider": "yfinance (Delayed Fallback)",
                "realtime_provider": broker_name,
                "fallback_provider": "yfinance (Delayed)",
                "configured": True,
                "connected": False,
                "token_connected": False,
                "status": "Fallback",
                "is_realtime": False,
                "asset_classes": list(self.asset_classes),
                "last_tick_utc": self._last_tick_utc.isoformat() if self._last_tick_utc else None,
                "last_error": self._last_error or "Awaiting daily broker token",
            }


class ForexRealtimeWSProvider(BasePriceProvider):
    """
    Real-time Forex WebSocket provider (Twelve Data `TWELVE_DATA_API_KEY`).
    Disabled unless `TWELVE_DATA_API_KEY` exists in `.env`; falls back to delayed yfinance.
    """

    name = "Twelve Data Forex WebSocket"
    asset_classes = ("Forex",)
    is_realtime = True
    pair_to_symbol = {"USD/INR": "USDINR", "EUR/INR": "EURINR", "GBP/USD": "GBPUSD"}

    def __init__(self) -> None:
        super().__init__()
        self._latest_ticks: Dict[str, Dict[str, Any]] = {}
        self._connected: bool = False
        self._last_tick_utc: Optional[datetime] = None
        self._last_error: Optional[str] = None

    def is_configured(self) -> bool:
        return bool(_clean_env("TWELVE_DATA_API_KEY"))

    def ws_connect(self, url: str):
        return websockets.connect(url, ping_interval=20, ping_timeout=20, close_timeout=5)

    def handle_raw_message(self, raw_message: str, received_utc: Optional[datetime] = None) -> Optional[Tuple[str, Dict[str, Any]]]:
        now = received_utc or datetime.now(timezone.utc)
        try:
            msg = json.loads(raw_message)
        except Exception:
            return None
        if not isinstance(msg, dict) or msg.get("event") != "price":
            return None
        sym = self.pair_to_symbol.get(str(msg.get("symbol", "")).upper())
        if not sym:
            return None
        try:
            price_val = float(msg["price"])
        except (KeyError, TypeError, ValueError):
            return None
        if price_val <= 0:
            return None

        price_r = round(price_val, 4)
        with self._lock:
            prev_r = round(float(self._latest_ticks.get(sym, {}).get("previous_close") or price_r), 4)
            ts = now
            if isinstance(msg.get("timestamp"), (int, float)) and msg["timestamp"] > 0:
                ts = datetime.fromtimestamp(float(msg["timestamp"]), tz=timezone.utc)
            tick_data = {
                "price": price_r,
                "previous_close": prev_r,
                "change": round(price_r - prev_r, 4),
                "change_pct": round(((price_val - prev_r) / max(prev_r, 1e-8)) * 100.0, 2),
                "timestamp": ts,
                "received_at": now,
                "provider": f"{self.name} ({sym})",
                "is_realtime": True,
            }
            self._latest_ticks[sym] = dict(tick_data)
            self._connected = True
            self._last_tick_utc = ts
            self._last_error = None
        self._emit_tick(sym, tick_data)
        return sym, tick_data

    async def connect(self) -> bool:
        key = _clean_env("TWELVE_DATA_API_KEY")
        if not key:
            with self._lock:
                self._connected = False
                self._last_error = None
            return False
        url = f"wss://ws.twelvedata.com/v1/quotes/price?apikey={key}"
        try:
            async with self.ws_connect(url) as ws:
                with self._lock:
                    self._connected = True
                    self._last_error = None
                await ws.send(json.dumps({"action": "subscribe", "params": {"symbols": ",".join(self.pair_to_symbol.keys())}}))
                async for raw in ws:
                    self.handle_raw_message(raw if isinstance(raw, str) else raw.decode("utf-8", errors="ignore"))
            return True
        except asyncio.CancelledError:
            raise
        except Exception:
            with self._lock:
                self._connected = False
                self._last_error = "Forex WebSocket unavailable; falling back to yfinance"
            logger.warning("Twelve Data Forex WebSocket unavailable; falling back to delayed yfinance.")
            return False

    async def subscribe(self, symbols: Iterable[str]) -> None:
        wanted = {s.strip().upper() for s in symbols if s and s.strip().upper() in self.pair_to_symbol.values()}
        with self._lock:
            self._subscribed_symbols.update(wanted)

    def get_latest_ticks(self) -> Dict[str, Dict[str, Any]]:
        if not self.is_configured():
            return {}
        with self._lock:
            return {sym: dict(data) for sym, data in self._latest_ticks.items()}

    def clear_state(self) -> None:
        with self._lock:
            self._latest_ticks.clear()
            self._connected = False
            self._last_tick_utc = None
            self._last_error = None

    def status(self) -> Dict[str, Any]:
        if not self.is_configured():
            return {
                "id": "forex_realtime_ws",
                "provider": "yfinance (Delayed)",
                "realtime_provider": self.name,
                "fallback_provider": "yfinance (Delayed)",
                "configured": False,
                "connected": False,
                "status": "Not configured",
                "is_realtime": False,
                "asset_classes": list(self.asset_classes),
                "last_tick_utc": None,
                "last_error": None,
            }
        with self._lock:
            if self._connected:
                return {
                    "id": "forex_realtime_ws",
                    "provider": self.name,
                    "realtime_provider": self.name,
                    "fallback_provider": "yfinance (Delayed)",
                    "configured": True,
                    "connected": True,
                    "status": "Connected",
                    "is_realtime": True,
                    "asset_classes": list(self.asset_classes),
                    "last_tick_utc": self._last_tick_utc.isoformat() if self._last_tick_utc else None,
                    "last_error": None,
                }
            return {
                "id": "forex_realtime_ws",
                "provider": "yfinance (Delayed Fallback)",
                "realtime_provider": self.name,
                "fallback_provider": "yfinance (Delayed)",
                "configured": True,
                "connected": False,
                "status": "Fallback",
                "is_realtime": False,
                "asset_classes": list(self.asset_classes),
                "last_tick_utc": self._last_tick_utc.isoformat() if self._last_tick_utc else None,
                "last_error": self._last_error,
            }


class ProviderRegistry:
    """Coordinates all pluggable price providers across the 6 Assetra asset classes."""

    def __init__(self) -> None:
        self.crypto_ws = CoinbaseCryptoWSProvider()
        self.us_ws = FinnhubUSWSProvider()
        self.indian_broker = IndianBrokerProvider()
        self.forex_ws = ForexRealtimeWSProvider()
        self.yfinance_delayed = YFinanceDelayedProvider()
        self.mfapi_daily = MFAPIDailyProvider()
        self._sse_lock = threading.RLock()
        self._sse_queues: Dict[int, Tuple[Optional[Set[str]], asyncio.AbstractEventLoop, asyncio.Queue]] = {}
        self._opt_tasks: Dict[str, asyncio.Task] = {}

        for provider in (self.us_ws, self.indian_broker, self.forex_ws):
            provider.on_tick(self._fanout_provider_tick)

    def _fanout_provider_tick(self, sym: str, tick_data: Dict[str, Any]) -> None:
        with self._sse_lock:
            subs = list(self._sse_queues.values())
        for sym_filter, loop, queue in subs:
            if sym_filter is not None and sym.upper() not in sym_filter:
                continue
            try:
                if not loop.is_closed():
                    loop.call_soon_threadsafe(queue.put_nowait, (sym.upper(), dict(tick_data)))
            except Exception:
                pass

    def attach_sse_subscriber(
        self,
        sub_id: int,
        sym_filter: Optional[Set[str]],
        loop: asyncio.AbstractEventLoop,
        queue: asyncio.Queue,
    ) -> None:
        with self._sse_lock:
            self._sse_queues[sub_id] = (sym_filter, loop, queue)
            want_us = self.us_ws.is_configured() and (
                sym_filter is None or any(s in self.us_ws.supported_symbols for s in sym_filter)
            )
            want_fx = self.forex_ws.is_configured() and (
                sym_filter is None or any(s in self.forex_ws.pair_to_symbol.values() for s in sym_filter)
            )
            if want_us and ("us_ws" not in self._opt_tasks or self._opt_tasks["us_ws"].done()):
                self._opt_tasks["us_ws"] = loop.create_task(self.us_ws.connect())
            if want_fx and ("forex_ws" not in self._opt_tasks or self._opt_tasks["forex_ws"].done()):
                self._opt_tasks["forex_ws"] = loop.create_task(self.forex_ws.connect())

    async def detach_sse_subscriber(self, sub_id: int) -> None:
        to_cancel: List[asyncio.Task] = []
        with self._sse_lock:
            self._sse_queues.pop(sub_id, None)
            if not self._sse_queues:
                to_cancel = list(self._opt_tasks.values())
                self._opt_tasks.clear()
        for t in to_cancel:
            if not t.done():
                t.cancel()
                try:
                    await t
                except asyncio.CancelledError:
                    pass
                except Exception:
                    pass

    def clear_all_realtime_states(self) -> None:
        crypto_ws.clear_realtime_crypto_state()
        self.us_ws.clear_state()
        self.indian_broker.clear_state()
        self.forex_ws.clear_state()

    def get_realtime_ticks(self) -> Dict[str, Dict[str, Any]]:
        merged: Dict[str, Dict[str, Any]] = {}
        merged.update(self.crypto_ws.get_latest_ticks())
        merged.update(self.us_ws.get_latest_ticks())
        merged.update(self.indian_broker.get_latest_ticks())
        merged.update(self.forex_ws.get_latest_ticks())
        return merged

    def is_realtime_connected_for(self, symbol: str) -> bool:
        sym = (symbol or "").strip().upper()
        if sym in self.crypto_ws.supported_symbols:
            return bool(crypto_ws.get_ws_status().get("connected"))
        if sym in self.us_ws.supported_symbols:
            return bool(self.us_ws.is_configured() and self.us_ws._connected)
        if sym in self.indian_broker.supported_symbols:
            return bool(self.indian_broker.is_configured() and self.indian_broker.has_daily_token() and self.indian_broker._connected)
        if sym in self.forex_ws.pair_to_symbol.values():
            return bool(self.forex_ws.is_configured() and self.forex_ws._connected)
        return False

    def get_provider_summary_rows(
        self,
        category_freshness: Optional[Dict[str, str]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Returns one sanitized diagnostic row per Assetra asset class for the Settings panel:
        `asset_class`, `provider`, `status` (Connected / Not configured / Fallback), `freshness`,
        and safe broker connection metadata (never secrets or tokens).
        """
        fresh_map = category_freshness or {}
        c_st = self.crypto_ws.status()
        us_st = self.us_ws.status()
        in_st = self.indian_broker.status()
        fx_st = self.forex_ws.status()
        mf_st = self.mfapi_daily.status()

        gold_provider = in_st["provider"] if in_st["status"] == "Connected" else "yfinance (GOLDBEES.NS & GC=F × INR=X)"
        gold_status = in_st["status"] if in_st["configured"] else "Not configured"

        rows = [
            {
                "asset_class": "Cryptocurrencies",
                "provider": c_st["provider"],
                "realtime_option": "Coinbase Exchange WebSocket (Public)",
                "status": c_st["status"],
                "freshness": fresh_map.get("Cryptocurrencies") or ("Live" if c_st["connected"] else "Delayed"),
                "is_realtime": c_st["is_realtime"],
                "requires_key": False,
            },
            {
                "asset_class": "US Stocks",
                "provider": us_st["provider"],
                "realtime_option": "Finnhub / Alpaca WebSocket (.env FINNHUB_API_KEY)",
                "status": us_st["status"],
                "freshness": fresh_map.get("US Stocks") or "Delayed",
                "is_realtime": us_st["is_realtime"],
                "requires_key": True,
            },
            {
                "asset_class": "Indian Stocks",
                "provider": in_st["provider"],
                "realtime_option": "Upstox / Angel One SmartAPI (.env + daily token)",
                "status": in_st["status"],
                "freshness": fresh_map.get("Indian Stocks") or "Delayed",
                "is_realtime": in_st["is_realtime"],
                "requires_key": True,
                "broker_configured": in_st["configured"],
                "broker_token_connected": in_st.get("token_connected", False),
            },
            {
                "asset_class": "Gold",
                "provider": gold_provider,
                "realtime_option": "Upstox (GOLDBEES) + yfinance (GC=F × INR=X)",
                "status": gold_status,
                "freshness": fresh_map.get("Gold") or "Delayed",
                "is_realtime": in_st["is_realtime"],
                "requires_key": True,
            },
            {
                "asset_class": "Forex",
                "provider": fx_st["provider"],
                "realtime_provider": fx_st.get("realtime_provider"),
                "realtime_option": "Twelve Data WebSocket (.env TWELVE_DATA_API_KEY)",
                "status": fx_st["status"],
                "freshness": fresh_map.get("Forex") or "Delayed",
                "is_realtime": fx_st["is_realtime"],
                "requires_key": True,
            },
            {
                "asset_class": "Mutual Funds",
                "provider": mf_st["provider"],
                "realtime_option": "AMFI Daily NAV (static)",
                "status": mf_st["status"],
                "freshness": "NAV updated daily",
                "is_realtime": False,
                "requires_key": False,
            },
        ]
        return rows


_REGISTRY = ProviderRegistry()


def get_provider_registry() -> ProviderRegistry:
    return _REGISTRY
