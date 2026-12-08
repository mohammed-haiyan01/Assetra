import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/api';

const LiveQuotesContext = createContext(null);

const UI_BATCH_INTERVAL_MS = 1000;
const LIVE_FRESHNESS_MAX_AGE_MS = 5000;

export function computeClientFreshness(quote, fallbackCategory = '', fallbackDataSource = 'real', nowMs = Date.now()) {
  const cat = (quote?.category || fallbackCategory || '').trim();
  const dataSource = (quote?.data_source || fallbackDataSource || 'synthetic').toLowerCase();

  if (dataSource !== 'real' || quote?.freshness === 'Demo') {
    return 'Demo';
  }
  if (cat === 'Mutual Funds' || quote?.freshness === 'NAV updated daily') {
    return 'NAV updated daily';
  }
  if (!quote) {
    return 'Delayed';
  }
  if (quote.freshness === 'Market closed' || quote.market_open === false) {
    return 'Market closed';
  }
  if (quote.freshness === 'Delayed') {
    return 'Delayed';
  }
  if (quote.freshness === 'Live') {
    const tsMs = quote.timestamp ? Date.parse(quote.timestamp) : NaN;
    if (!Number.isFinite(tsMs) || Math.max(0, nowMs - tsMs) >= LIVE_FRESHNESS_MAX_AGE_MS) {
      return 'Delayed';
    }
    return 'Live';
  }
  return quote.freshness || 'Delayed';
}

export function LiveQuotesProvider({ children, enabled = true }) {
  const [quotes, setQuotes] = useState({});
  const [fxRateUsdInr, setFxRateUsdInr] = useState(84.2);
  const [lastFetchedAt, setLastFetchedAt] = useState(null);
  const [lastTickReceivedMs, setLastTickReceivedMs] = useState(null);
  const [ticksPerMinute, setTicksPerMinute] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isPaused, setIsPaused] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(
    () => (typeof document !== 'undefined' ? Boolean(document.hidden) : false)
  );
  const [connectionStatus, setConnectionStatus] = useState('connecting'); // 'connecting' | 'live' | 'paused' | 'tab-hidden' | 'reconnecting'
  const [screenSymbolsKey, setScreenSymbolsKey] = useState('');
  const [watchlist, setWatchlist] = useState([]);
  const [watchlistBusy, setWatchlistBusy] = useState({});
  const [retryCounter, setRetryCounter] = useState(0);

  const esRef = useRef(null);
  const reconnectTimerRef = useRef(null);

  // Batching refs (~1 UI flush per second even under high-frequency exchange bursts)
  const pendingQuotesRef = useRef({});
  const pendingFxRef = useRef(null);
  const pendingFetchedAtRef = useRef(null);
  const flushTimerRef = useRef(null);
  const lastFlushMsRef = useRef(0);
  const tickWindowMsRef = useRef([]);
  const lastSeenQuotePricesRef = useRef({});

  // Sync browser visibilitychange to auto-pause SSE when tab is hidden
  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const handleVisibility = () => {
      setIsTabHidden(Boolean(document.hidden));
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // 1-second clock for "updated Xs ago", "ticks per minute" sliding window, and honest 5s Live -> Delayed aging
  useEffect(() => {
    if (isTabHidden) return undefined;
    const id = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      const cutoff = current - 60000;
      tickWindowMsRef.current = tickWindowMsRef.current.filter((t) => t >= cutoff);
      setTicksPerMinute(tickWindowMsRef.current.length);
    }, 1000);
    return () => clearInterval(id);
  }, [isTabHidden]);

  const flushPendingUpdates = useCallback(() => {
    const batchedQuotes = pendingQuotesRef.current;
    const hasQuotes = Object.keys(batchedQuotes).length > 0;
    const fx = pendingFxRef.current;
    const fetched = pendingFetchedAtRef.current;

    pendingQuotesRef.current = {};
    pendingFxRef.current = null;
    pendingFetchedAtRef.current = null;
    lastFlushMsRef.current = Date.now();

    if (hasQuotes) {
      setQuotes((prev) => ({ ...prev, ...batchedQuotes }));
    }
    if (fx !== null && fx !== undefined) {
      setFxRateUsdInr(Number(fx));
    }
    if (fetched) {
      setLastFetchedAt(fetched);
    }
    const now = Date.now();
    setNowMs(now);
    const cutoff = now - 60000;
    tickWindowMsRef.current = tickWindowMsRef.current.filter((t) => t >= cutoff);
    setTicksPerMinute(tickWindowMsRef.current.length);
    setLastTickReceivedMs(now);
    setConnectionStatus('live');
  }, []);

  // Load Watchlist from SQLite on mount
  const loadWatchlist = useCallback(async () => {
    if (!enabled) return;
    try {
      const data = await api.getWatchlist();
      setWatchlist(data.symbols || []);
    } catch {
      // keep existing watchlist cleanly without raw error
    }
  }, [enabled]);

  useEffect(() => {
    loadWatchlist();
  }, [loadWatchlist]);

  const toggleWatchlist = useCallback(
    async (symbol) => {
      const sym = (symbol || '').toUpperCase();
      if (!sym) return;
      const exists = watchlist.includes(sym);
      setWatchlistBusy((prev) => ({ ...prev, [sym]: true }));
      try {
        const res = exists ? await api.removeFromWatchlist(sym) : await api.addToWatchlist(sym);
        setWatchlist(res.symbols || []);
      } catch {
        // leave unchanged gracefully
      } finally {
        setWatchlistBusy((prev) => ({ ...prev, [sym]: false }));
      }
    },
    [watchlist]
  );

  const registerScreenSymbols = useCallback((symbolsArray) => {
    const clean = Array.from(
      new Set(
        [...(symbolsArray || []), 'USDINR']
          .map((s) => (s || '').trim().toUpperCase())
          .filter(Boolean)
      )
    ).sort();
    const nextKey = clean.join(',');
    setScreenSymbolsKey((prev) => (prev === nextKey ? prev : nextKey));
  }, []);

  const togglePause = useCallback(() => {
    setIsPaused((prev) => !prev);
  }, []);

  // Manage single EventSource SSE connection for visible symbols
  useEffect(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    if (!enabled) {
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
      return undefined;
    }

    if (isPaused) {
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
      setConnectionStatus('paused');
      return undefined;
    }

    if (isTabHidden) {
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
      setConnectionStatus('tab-hidden');
      return undefined;
    }

    const querySyms = new Set(
      (screenSymbolsKey ? screenSymbolsKey.split(',') : []).filter(Boolean)
    );
    watchlist.forEach((s) => querySyms.add(s));
    querySyms.add('USDINR');

    const symbolsParam = Array.from(querySyms).sort().join(',');
    const url = symbolsParam
      ? `/api/quotes/stream?symbols=${encodeURIComponent(symbolsParam)}`
      : '/api/quotes/stream';

    setConnectionStatus((prev) => (prev === 'live' ? 'live' : prev === 'reconnecting' ? 'reconnecting' : 'connecting'));

    const es = new EventSource(url);
    esRef.current = es;

    const handleQuotesPayload = (rawData) => {
      try {
        const payload = JSON.parse(rawData);
        const now = Date.now();
        let nonStaticTickIncrement = 0;

        if (payload?.quotes) {
          Object.entries(payload.quotes).forEach(([sym, q]) => {
            pendingQuotesRef.current[sym] = q;
            const isMF = q?.category === 'Mutual Funds' || q?.freshness === 'NAV updated daily';
            if (!isMF) {
              const prevSeen = lastSeenQuotePricesRef.current[sym];
              const priceChanged = prevSeen === undefined || Number(prevSeen.price) !== Number(q.price);
              const tsChanged = !prevSeen || prevSeen.timestamp !== q.timestamp;
              if (payload.tick_source === 'websocket' || priceChanged || tsChanged) {
                nonStaticTickIncrement += 1;
              }
              lastSeenQuotePricesRef.current[sym] = { price: q.price, timestamp: q.timestamp };
            }
          });
        }

        if (nonStaticTickIncrement > 0) {
          // Record incoming tick event (1 per payload tick per arriving update)
          const countToPush = payload?.tick_source === 'websocket' ? nonStaticTickIncrement : 1;
          for (let i = 0; i < countToPush; i += 1) {
            tickWindowMsRef.current.push(now);
          }
        }

        if (payload?.fx_rate_usd_inr) {
          pendingFxRef.current = Number(payload.fx_rate_usd_inr);
        }
        pendingFetchedAtRef.current = payload?.fetched_at || new Date(now).toISOString();

        const elapsed = now - lastFlushMsRef.current;
        if (lastFlushMsRef.current === 0 || elapsed >= UI_BATCH_INTERVAL_MS) {
          if (flushTimerRef.current) {
            clearTimeout(flushTimerRef.current);
            flushTimerRef.current = null;
          }
          flushPendingUpdates();
        } else if (!flushTimerRef.current) {
          const waitMs = Math.max(40, UI_BATCH_INTERVAL_MS - elapsed);
          flushTimerRef.current = setTimeout(() => {
            flushTimerRef.current = null;
            flushPendingUpdates();
          }, waitMs);
        }
      } catch {
        // ignore malformed chunk without crashing
      }
    };

    es.addEventListener('quotes', (event) => {
      handleQuotesPayload(event.data);
    });

    es.onmessage = (event) => {
      handleQuotesPayload(event.data);
    };

    es.onerror = () => {
      // Keep last known prices and display clean "Reconnecting" state — never raw error
      try {
        es.close();
      } catch {
        // ignore close error
      }
      if (esRef.current === es) {
        esRef.current = null;
      }
      setConnectionStatus('reconnecting');
      reconnectTimerRef.current = setTimeout(() => {
        setRetryCounter((c) => c + 1);
      }, 2500);
    };

    return () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      try {
        es.close();
      } catch {
        // ignore
      }
      if (esRef.current === es) {
        esRef.current = null;
      }
    };
  }, [enabled, isPaused, isTabHidden, screenSymbolsKey, watchlist, retryCounter, flushPendingUpdates]);

  const getEffectiveFreshness = useCallback(
    (symbol, fallbackCategory = '', fallbackDataSource = 'real') => {
      const sym = (symbol || '').toUpperCase();
      return computeClientFreshness(quotes[sym], fallbackCategory, fallbackDataSource, nowMs);
    },
    [quotes, nowMs]
  );

  const value = useMemo(
    () => ({
      quotes,
      fxRateUsdInr,
      lastFetchedAt,
      lastTickReceivedMs,
      ticksPerMinute,
      nowMs,
      getEffectiveFreshness,
      isPaused,
      isTabHidden,
      connectionStatus,
      togglePause,
      registerScreenSymbols,
      watchlist,
      watchlistBusy,
      toggleWatchlist,
      reloadWatchlist: loadWatchlist
    }),
    [
      quotes,
      fxRateUsdInr,
      lastFetchedAt,
      lastTickReceivedMs,
      ticksPerMinute,
      nowMs,
      getEffectiveFreshness,
      isPaused,
      isTabHidden,
      connectionStatus,
      togglePause,
      registerScreenSymbols,
      watchlist,
      watchlistBusy,
      toggleWatchlist,
      loadWatchlist
    ]
  );

  return <LiveQuotesContext.Provider value={value}>{children}</LiveQuotesContext.Provider>;
}

export function useLiveQuotes() {
  const ctx = useContext(LiveQuotesContext);
  if (!ctx) {
    return {
      quotes: {},
      fxRateUsdInr: 84.2,
      lastFetchedAt: null,
      lastTickReceivedMs: null,
      ticksPerMinute: 0,
      nowMs: Date.now(),
      getEffectiveFreshness: (_s, cat = '', ds = 'real') =>
        ds !== 'real' ? 'Demo' : cat === 'Mutual Funds' ? 'NAV updated daily' : 'Delayed',
      isPaused: false,
      isTabHidden: false,
      connectionStatus: 'connecting',
      togglePause: () => {},
      registerScreenSymbols: () => {},
      watchlist: [],
      watchlistBusy: {},
      toggleWatchlist: () => {},
      reloadWatchlist: () => {}
    };
  }
  return ctx;
}
