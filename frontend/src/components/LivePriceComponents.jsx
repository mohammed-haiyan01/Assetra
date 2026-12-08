import React, { useEffect, useRef, useState } from 'react';
import { Activity, Clock, Pause, Play, Radio, Star, WifiOff } from 'lucide-react';
import { useLiveQuotes } from '../context/LiveQuotesContext';
import { formatNativeAssetPrice, formatTimeHHMMSS } from '../utils/formatters';

function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch {
    return false;
  }
}

export function FreshnessBadge({ freshness = 'Demo', compact = false }) {
  const label = freshness || 'Demo';
  let classes = 'bg-amber-500/15 text-amber-300 border-amber-500/35';
  let showDot = false;

  if (label === 'Live') {
    classes = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
    showDot = true;
  } else if (label === 'Delayed' || label === 'Syncing') {
    classes = 'bg-amber-500/15 text-amber-300 border-amber-500/35';
  } else if (label === 'Market closed') {
    classes = 'bg-slate-800/90 text-slate-300 border-slate-700';
  } else if (label === 'NAV updated daily') {
    classes = 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35';
  }

  return (
    <span
      data-testid={`freshness-badge-${label.toLowerCase().replace(/\s+/g, '-')}`}
      className={`inline-flex items-center gap-1 font-mono rounded-full border whitespace-nowrap ${
        compact ? 'text-[10px] px-1.5 py-0.5' : 'text-[10px] px-2 py-0.5'
      } ${classes}`}
    >
      {showDot && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse motion-reduce:animate-none" />}
      <span>{label}</span>
    </span>
  );
}

export function LivePriceValue({
  symbol,
  fallbackPrice,
  currency = 'INR',
  category = '',
  className = ''
}) {
  const { quotes } = useLiveQuotes();
  const quote = quotes[symbol];
  const targetRaw = quote?.price ?? fallbackPrice;
  const targetNum = Number(targetRaw);
  const shouldAnimate =
    category !== 'Mutual Funds' &&
    quote?.freshness !== 'NAV updated daily' &&
    quote?.animate !== false;

  const [animatedPrice, setAnimatedPrice] = useState(targetRaw);
  const [flashState, setFlashState] = useState({ dir: 'none', seq: 0 });
  const prevTargetRef = useRef(targetRaw);
  const currentRenderedRef = useRef(Number.isFinite(targetNum) ? targetNum : 0);
  const rafRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(() => {
    const prev = prevTargetRef.current;
    const prevNum = Number(prev);

    if (
      shouldAnimate &&
      prev !== undefined &&
      prev !== null &&
      targetRaw !== undefined &&
      targetRaw !== null &&
      Number.isFinite(targetNum) &&
      Number.isFinite(prevNum) &&
      targetNum !== prevNum
    ) {
      const dir = targetNum > prevNum ? 'up' : 'down';
      setFlashState((s) => ({ dir, seq: s.seq + 1 }));

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setFlashState((s) => ({ ...s, dir: 'none' }));
      }, 1500);

      // Smooth numeric glide via requestAnimationFrame (~240ms ease-out)
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (prefersReducedMotion()) {
        currentRenderedRef.current = targetNum;
        setAnimatedPrice(targetNum);
      } else {
        const startVal = Number.isFinite(currentRenderedRef.current) ? currentRenderedRef.current : prevNum;
        const duration = 240;
        const decimals = targetNum < 10 ? 4 : 2;
        const startTime = performance.now();

        const step = (now) => {
          const t = Math.min(1, (now - startTime) / duration);
          const eased = 1 - (1 - t) * (1 - t);
          const interpolated = startVal + (targetNum - startVal) * eased;
          const rounded = Number(interpolated.toFixed(decimals));
          currentRenderedRef.current = rounded;
          setAnimatedPrice(t >= 1 ? targetNum : rounded);
          if (t < 1) {
            rafRef.current = requestAnimationFrame(step);
          } else {
            currentRenderedRef.current = targetNum;
            rafRef.current = null;
          }
        };
        rafRef.current = requestAnimationFrame(step);
      }
    } else {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      currentRenderedRef.current = Number.isFinite(targetNum) ? targetNum : 0;
      setAnimatedPrice(targetRaw);
    }

    prevTargetRef.current = targetRaw;
  }, [targetRaw, targetNum, shouldAnimate]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
  }, []);

  const altClass = flashState.seq % 2 === 1 ? 'flash-alt' : '';
  const flashClass =
    flashState.dir === 'up'
      ? `price-flash-up ${altClass}`
      : flashState.dir === 'down'
      ? `price-flash-down ${altClass}`
      : '';

  return (
    <span
      data-testid={`live-price-${symbol}`}
      data-flash={flashState.dir}
      data-tick-seq={flashState.seq}
      className={`inline-block font-mono tabular-nums transition-colors ${flashClass} ${className}`}
    >
      {formatNativeAssetPrice(shouldAnimate ? animatedPrice : targetRaw, quote?.currency || currency)}
    </span>
  );
}

export function LiveMetaRow({ symbol, category = '', dataSource = 'real', provider = '', compact = false }) {
  const { quotes, lastFetchedAt, nowMs, getEffectiveFreshness } = useLiveQuotes();
  const quote = quotes[symbol];
  const isMF = category === 'Mutual Funds' || quote?.category === 'Mutual Funds';
  const freshness = getEffectiveFreshness(symbol, category, dataSource);
  const rawTs = quote?.timestamp || lastFetchedAt;
  const timeText = formatTimeHHMMSS(rawTs);

  const sourceLabel =
    quote?.provider ||
    provider ||
    (freshness === 'Demo'
      ? 'Synthetic Demo'
      : isMF
      ? 'mfapi.in (AMFI Daily NAV)'
      : category === 'Cryptocurrencies'
      ? 'Coinbase WebSocket / CoinGecko'
      : 'yfinance (Delayed)');

  let ageText = null;
  if (!isMF && rawTs) {
    const parsedMs = Date.parse(rawTs);
    if (Number.isFinite(parsedMs)) {
      const ageSec = Math.max(0, Math.floor((nowMs - parsedMs) / 1000));
      ageText = ageSec < 60 ? `${ageSec}s ago` : `${Math.floor(ageSec / 60)}m ago`;
    }
  }

  return (
    <div
      data-testid={`live-meta-${symbol}`}
      className={`flex flex-wrap items-center gap-1.5 ${compact ? 'mt-1' : 'mt-1.5'}`}
    >
      <FreshnessBadge freshness={freshness} compact={compact} />
      <span
        data-testid={`last-updated-${symbol}`}
        className="text-[10px] font-mono text-slate-400 inline-flex items-center gap-1"
      >
        <Clock className="w-2.5 h-2.5 text-slate-500" />
        <span>Last updated {timeText}</span>
        {ageText && (
          <span data-testid={`live-age-${symbol}`} className="text-slate-500">
            ({ageText})
          </span>
        )}
      </span>
      <span
        data-testid={`live-source-${symbol}`}
        className="text-[10px] font-mono text-slate-400"
      >
        Source: {sourceLabel}
      </span>
    </div>
  );
}

export function LiveStreamControls({ showDisclaimer = true }) {
  const {
    connectionStatus,
    isPaused,
    togglePause,
    lastFetchedAt,
    lastTickReceivedMs,
    ticksPerMinute,
    nowMs
  } = useLiveQuotes();
  const formattedTime = formatTimeHHMMSS(lastFetchedAt);

  let updatedAgoLabel = '--';
  const refMs = lastTickReceivedMs || (lastFetchedAt ? Date.parse(lastFetchedAt) : NaN);
  if (Number.isFinite(refMs)) {
    const sec = Math.max(0, Math.floor((nowMs - refMs) / 1000));
    updatedAgoLabel = sec < 60 ? `updated ${sec}s ago` : `updated ${Math.floor(sec / 60)}m ago`;
  }

  let statusPill = (
    <span
      data-testid="live-status-badge"
      className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/35"
    >
      <Radio className="w-3 h-3 text-emerald-400 animate-pulse motion-reduce:animate-none" />
      <span>Stream Live</span>
    </span>
  );

  if (connectionStatus === 'reconnecting') {
    statusPill = (
      <span
        data-testid="live-status-badge"
        className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/40"
      >
        <WifiOff className="w-3 h-3 text-amber-400" />
        <span>Reconnecting</span>
      </span>
    );
  } else if (connectionStatus === 'paused') {
    statusPill = (
      <span
        data-testid="live-status-badge"
        className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 border border-slate-700"
      >
        <Pause className="w-3 h-3 text-slate-400" />
        <span>Paused</span>
      </span>
    );
  } else if (connectionStatus === 'tab-hidden') {
    statusPill = (
      <span
        data-testid="live-status-badge"
        className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 border border-slate-700"
      >
        <Pause className="w-3 h-3 text-slate-400" />
        <span>Paused (Tab Hidden)</span>
      </span>
    );
  } else if (connectionStatus === 'connecting') {
    statusPill = (
      <span
        data-testid="live-status-badge"
        className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/35"
      >
        <Radio className="w-3 h-3 text-cyan-400" />
        <span>Connecting</span>
      </span>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[#0B1914]/90 border border-emerald-950 text-xs">
      <div className="flex flex-wrap items-center gap-2.5">
        {statusPill}
        <span
          data-testid="live-last-updated"
          className="text-[11px] font-mono text-slate-400 flex items-center gap-1"
        >
          <Clock className="w-3 h-3 text-slate-500" />
          <span>Last updated {formattedTime}</span>
        </span>
        <span
          data-testid="live-updated-ago"
          className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-slate-300 tabular-nums"
        >
          {updatedAgoLabel}
        </span>
        <span
          data-testid="live-ticks-per-minute"
          className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-900/60 text-emerald-300 inline-flex items-center gap-1 tabular-nums"
        >
          <Activity className="w-3 h-3 text-emerald-400" />
          <span>{ticksPerMinute} ticks/min</span>
        </span>
        {showDisclaimer && (
          <span className="text-[11px] text-slate-400 border-l border-slate-800 pl-2.5">
            Prices may be delayed. For education only.
          </span>
        )}
      </div>

      <button
        type="button"
        data-testid="live-pause-btn"
        onClick={togglePause}
        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
          isPaused
            ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/35'
            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
        }`}
      >
        {isPaused ? (
          <>
            <Play className="w-3 h-3 text-emerald-400" />
            <span>Resume Live</span>
          </>
        ) : (
          <>
            <Pause className="w-3 h-3 text-amber-400" />
            <span>Pause Live</span>
          </>
        )}
      </button>
    </div>
  );
}

export function WatchlistStarButton({ symbol, size = 'sm' }) {
  const { watchlist, watchlistBusy, toggleWatchlist } = useLiveQuotes();
  const sym = (symbol || '').toUpperCase();
  const isStarred = watchlist.includes(sym);
  const busy = Boolean(watchlistBusy[sym]);

  return (
    <button
      type="button"
      data-testid={`watchlist-toggle-${sym}`}
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation();
        toggleWatchlist(sym);
      }}
      title={isStarred ? `Remove ${sym} from Watchlist` : `Add ${sym} to Watchlist`}
      aria-label={isStarred ? `Remove ${sym} from Watchlist` : `Add ${sym} to Watchlist`}
      className={`inline-flex items-center justify-center rounded-lg border transition-colors ${
        size === 'md' ? 'p-2' : 'p-1.5'
      } ${
        isStarred
          ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
          : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-amber-300 hover:border-amber-500/30'
      }`}
    >
      <Star className={`${size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5'} ${isStarred ? 'fill-amber-400 text-amber-400' : ''}`} />
    </button>
  );
}
