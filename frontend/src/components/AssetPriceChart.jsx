import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart2, Calendar, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  ComposedChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { FreshnessBadge } from './LivePriceComponents';
import { useLiveQuotes } from '../context/LiveQuotesContext';
import { api } from '../services/api';
import { formatNativeAssetPrice, formatTimeHHMMSS } from '../utils/formatters';

const RANGES = ['1D', '1W', '1M', '6M', '1Y', '5Y'];
const DEFAULT_1D_WINDOW_POINTS = 60;
const EXTRA_APPEND_HEADROOM = 2;

function CandlestickShape(props) {
  const { x = 0, y = 0, width = 6, height = 0, payload } = props;
  if (!payload || payload.high === undefined || payload.low === undefined) return null;

  const isUp = Number(payload.close) >= Number(payload.open);
  const color = isUp ? '#10B981' : '#F43F5E';

  const topY = height < 0 ? y + height : y;
  const safeH = Math.max(Math.abs(height || 0), 2);
  const high = Number(payload.high);
  const low = Number(payload.low);
  const open = Number(payload.open);
  const close = Number(payload.close);
  const span = Math.max(high - low, 1e-8);

  const openY = topY + ((high - open) / span) * safeH;
  const closeY = topY + ((high - close) / span) * safeH;

  const bodyTop = Math.min(openY, closeY);
  const bodyHeight = Math.max(2, Math.abs(closeY - openY));
  const candleWidth = Math.max(3, Math.min(12, width * 0.72));
  const cx = x + width / 2;
  const rectX = cx - candleWidth / 2;

  return (
    <g data-testid="candlestick-bar">
      <line x1={cx} y1={topY} x2={cx} y2={topY + safeH} stroke={color} strokeWidth={1.3} />
      <rect
        x={rectX}
        y={bodyTop}
        width={candleWidth}
        height={bodyHeight}
        fill={isUp ? '#10B981' : '#F43F5E'}
        stroke={color}
        strokeWidth={1}
        rx={1}
      />
    </g>
  );
}

function CustomPriceTooltip({ active, payload, currency, priceLabel }) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div
      data-testid="asset-chart-tooltip"
      className="rounded-xl bg-[#0B1914]/95 border border-emerald-900/80 px-3 py-2 text-[11px] font-mono shadow-xl space-y-1"
    >
      <div className="text-slate-300 font-semibold border-b border-slate-800 pb-1">
        {pt.label || pt.date}
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-400">{priceLabel || 'Close'}:</span>
        <span className="text-emerald-300 font-bold">
          {formatNativeAssetPrice(pt.close_price ?? pt.close, currency)}
        </span>
      </div>
      {pt.open !== undefined && (
        <div className="grid grid-cols-3 gap-2 text-[10px] text-slate-400 pt-0.5">
          <span>O: {formatNativeAssetPrice(pt.open, currency)}</span>
          <span>H: {formatNativeAssetPrice(pt.high, currency)}</span>
          <span>L: {formatNativeAssetPrice(pt.low, currency)}</span>
        </div>
      )}
    </div>
  );
}

const MemoLineChart = memo(function MemoLineChart({
  data,
  yDomain,
  tooltipElement,
  latestLivePoint
}) {
  const baseline = data.length > 0 ? Number(data[0].close_price ?? data[0].close) : null;

  return (
    <ResponsiveContainer width="100%" height="100%" debounce={120}>
      <AreaChart data={data}>
        <defs>
          <linearGradient id="assetPriceGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#10B981" stopOpacity={0.4} />
            <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
          </linearGradient>
        </defs>
        <XAxis
          dataKey="label"
          stroke="#475569"
          fontSize={10}
          tickLine={false}
          minTickGap={18}
          interval="preserveEnd"
        />
        <YAxis
          stroke="#475569"
          fontSize={10}
          tickLine={false}
          domain={yDomain}
          tickFormatter={(v) => Number(v).toFixed(Math.abs(v) < 10 ? 3 : 0)}
        />
        <Tooltip content={tooltipElement} />
        {baseline !== null && Number.isFinite(baseline) && (
          <ReferenceLine y={baseline} stroke="#334155" strokeDasharray="3 3" />
        )}
        <Area
          type="monotone"
          dataKey="close_price"
          stroke="#10B981"
          strokeWidth={2}
          fillOpacity={1}
          fill="url(#assetPriceGrad)"
          isAnimationActive={false}
        />
        {latestLivePoint && (
          <ReferenceDot
            x={latestLivePoint.label}
            y={latestLivePoint.close_price}
            r={4}
            fill="#10B981"
            stroke="#07110D"
            strokeWidth={1.5}
            isFront
          />
        )}
      </AreaChart>
    </ResponsiveContainer>
  );
});

const MemoCandleChart = memo(function MemoCandleChart({
  data,
  yDomain,
  tooltipElement
}) {
  return (
    <ResponsiveContainer width="100%" height="100%" debounce={120}>
      <ComposedChart data={data}>
        <XAxis
          dataKey="label"
          stroke="#475569"
          fontSize={10}
          tickLine={false}
          minTickGap={18}
          interval="preserveEnd"
        />
        <YAxis
          stroke="#475569"
          fontSize={10}
          tickLine={false}
          domain={yDomain}
          tickFormatter={(v) => Number(v).toFixed(Math.abs(v) < 10 ? 3 : 0)}
        />
        <Tooltip content={tooltipElement} />
        <Bar
          dataKey="wickRange"
          isAnimationActive={false}
          shape={<CandlestickShape />}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
});

export default function AssetPriceChart({ assetDetail }) {
  const { quotes, getEffectiveFreshness } = useLiveQuotes();
  const [selectedRange, setSelectedRange] = useState('1Y');
  const [chartType, setChartType] = useState('line'); // 'line' | 'candlestick'
  const [chartMeta, setChartMeta] = useState(null);
  const [chartSeries, setChartSeries] = useState({ points: [], appendCount: 0 });
  const [loadingRange, setLoadingRange] = useState(false);

  const seriesPoints = chartSeries.points;
  const liveAppendCount = chartSeries.appendCount;

  const windowCapacityRef = useRef(DEFAULT_1D_WINDOW_POINTS + EXTRA_APPEND_HEADROOM);
  const lastProcessedTickKeyRef = useRef('');

  const symbol = assetDetail?.symbol;
  const category = assetDetail?.category;
  const isMutualFund = category === 'Mutual Funds';
  const liveQuote = symbol ? quotes[symbol] : null;

  useEffect(() => {
    if (!symbol) return;
    let active = true;
    setLoadingRange(true);
    lastProcessedTickKeyRef.current = '';

    api
      .getAssetChart(symbol, selectedRange)
      .then((res) => {
        if (!active) return;
        setChartMeta(res);
        const rawPts = res.points || [];
        const initialWindow =
          selectedRange === '1D' && rawPts.length > DEFAULT_1D_WINDOW_POINTS
            ? rawPts.slice(-DEFAULT_1D_WINDOW_POINTS)
            : rawPts;
        windowCapacityRef.current = initialWindow.length + EXTRA_APPEND_HEADROOM;
        setChartSeries({ points: initialWindow, appendCount: 0 });
      })
      .catch(() => {
        if (!active) return;
        const fallback = (assetDetail?.historical_prices || []).map((p, idx, arr) => {
          const prev = idx > 0 ? arr[idx - 1].close_price : p.close_price;
          return {
            label: p.date,
            date: p.date,
            open: prev,
            high: Math.max(prev, p.close_price),
            low: Math.min(prev, p.close_price),
            close: p.close_price,
            close_price: p.close_price,
            wickRange: [Math.min(prev, p.close_price), Math.max(prev, p.close_price)]
          };
        });
        windowCapacityRef.current = fallback.length + EXTRA_APPEND_HEADROOM;
        setChartSeries({ points: fallback, appendCount: 0 });
      })
      .finally(() => {
        if (active) setLoadingRange(false);
      });

    return () => {
      active = false;
    };
  }, [symbol, selectedRange]);

  // Incrementally append new ticks in-place without redrawing or resetting the chart,
  // sliding the 1D visible window rightward as new live ticks arrive.
  useEffect(() => {
    if (!liveQuote || isMutualFund || liveQuote.animate === false || liveQuote.freshness === 'NAV updated daily') {
      return;
    }

    const newPrice = Number(liveQuote.price);
    if (!Number.isFinite(newPrice) || newPrice <= 0) return;

    const tickKey = `${liveQuote.timestamp || ''}|${newPrice}`;
    if (lastProcessedTickKeyRef.current === tickKey) return;

    setChartSeries((prev) => {
      const pts = prev.points;
      if (pts.length === 0) return prev;
      const lastPt = pts[pts.length - 1];
      const prevClose = Number(lastPt?.close_price ?? lastPt?.close ?? newPrice);
      const samePrice = Math.abs(newPrice - prevClose) < 1e-8;
      const sameTs = Boolean(liveQuote.timestamp && lastPt?.timestamp === liveQuote.timestamp);

      if (sameTs) return prev;
      if (samePrice && !(selectedRange === '1D' && liveQuote.is_realtime)) return prev;
      if (liveQuote.freshness === 'Market closed' && samePrice) return prev;

      lastProcessedTickKeyRef.current = tickKey;

      const tickTs = liveQuote.timestamp || new Date().toISOString();
      let tickLabel = formatTimeHHMMSS(tickTs);
      // Guarantee distinct XAxis label when two rapid ticks land within the same second
      if (tickLabel === lastPt?.label) {
        tickLabel = `${tickLabel}.${String(Date.now() % 1000).padStart(3, '0').slice(0, 1)}`;
      }
      const hi = Math.max(prevClose, newPrice);
      const lo = Math.min(prevClose, newPrice);
      const nextPoint = {
        label: tickLabel,
        date: tickLabel,
        timestamp: tickTs,
        open: prevClose,
        high: hi,
        low: lo,
        close: newPrice,
        close_price: newPrice,
        wickRange: [lo, hi],
        isLiveTick: true
      };

      const cap = Math.max(2, windowCapacityRef.current);
      const updated = [...pts, nextPoint];
      const nextPoints =
        selectedRange === '1D' && updated.length > cap
          ? updated.slice(updated.length - cap)
          : updated;
      return { points: nextPoints, appendCount: prev.appendCount + 1 };
    });
  }, [
    liveQuote?.price,
    liveQuote?.timestamp,
    liveQuote?.freshness,
    liveQuote?.animate,
    liveQuote?.is_realtime,
    isMutualFund,
    selectedRange,
    seriesPoints.length > 0
  ]);

  const yDomain = useMemo(() => {
    if (seriesPoints.length === 0) return ['auto', 'auto'];
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const p of seriesPoints) {
      const lo = Number(p.low ?? p.close_price ?? p.close);
      const hi = Number(p.high ?? p.close_price ?? p.close);
      if (lo < minVal) minVal = lo;
      if (hi > maxVal) maxVal = hi;
    }
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) return ['auto', 'auto'];
    const pad = Math.max((maxVal - minVal) * 0.08, maxVal * 0.002);
    return [Number((minVal - pad).toFixed(4)), Number((maxVal + pad).toFixed(4))];
  }, [seriesPoints]);

  const tooltipElement = useMemo(
    () => (
      <CustomPriceTooltip
        currency={assetDetail?.currency}
        priceLabel={assetDetail?.price_label}
      />
    ),
    [assetDetail?.currency, assetDetail?.price_label]
  );

  const latestLivePoint = useMemo(() => {
    const last = seriesPoints[seriesPoints.length - 1];
    return last?.isLiveTick ? last : null;
  }, [seriesPoints]);

  const effectiveFreshness = isMutualFund
    ? 'NAV updated daily'
    : liveQuote
    ? getEffectiveFreshness(symbol, category, assetDetail?.data_source)
    : chartMeta?.freshness || (assetDetail?.data_source === 'real' ? 'Delayed' : 'Demo');

  const sessionNote =
    selectedRange === '1D' && chartMeta?.session_date
      ? chartMeta.market_open
        ? `Intraday sliding window (${chartMeta.session_date})`
        : `Last trading session: ${chartMeta.session_date}`
      : `${selectedRange} history`;

  const windowStart = seriesPoints[0]?.timestamp || seriesPoints[0]?.label || '';
  const windowEnd =
    seriesPoints[seriesPoints.length - 1]?.timestamp ||
    seriesPoints[seriesPoints.length - 1]?.label ||
    '';

  return (
    <div data-testid="asset-price-chart-section" className="space-y-2.5">
      {/* Title + Range Buttons + Line/Candlestick Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
            {assetDetail?.price_label} ({selectedRange})
          </h4>
          <FreshnessBadge freshness={effectiveFreshness} compact />
          <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1">
            <Calendar className="w-3 h-3 text-emerald-400" />
            <span>{sessionNote}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Range selector */}
          <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-slate-800">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                data-testid={`chart-range-${r}`}
                onClick={() => setSelectedRange(r)}
                className={`px-2 py-1 rounded-md text-[11px] font-mono font-semibold transition-colors ${
                  selectedRange === r
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          {/* Line / Candlestick toggle */}
          <div className="inline-flex rounded-lg bg-slate-950 p-0.5 border border-slate-800">
            <button
              type="button"
              data-testid="chart-type-line"
              onClick={() => setChartType('line')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                chartType === 'line'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <TrendingUp className="w-3 h-3" />
              <span>Line</span>
            </button>
            <button
              type="button"
              data-testid="chart-type-candlestick"
              onClick={() => setChartType('candlestick')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                chartType === 'candlestick'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BarChart2 className="w-3 h-3" />
              <span>Candlestick</span>
            </button>
          </div>
        </div>
      </div>

      {/* Chart Canvas */}
      <div
        data-testid="asset-chart-canvas"
        data-window-start={windowStart}
        data-window-end={windowEnd}
        className="h-64 w-full bg-slate-950/40 p-2 rounded-xl border border-slate-800 relative"
      >
        {loadingRange && seriesPoints.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs font-mono text-slate-400">
            Loading {selectedRange} series...
          </div>
        ) : chartType === 'candlestick' ? (
          <MemoCandleChart
            data={seriesPoints}
            yDomain={yDomain}
            tooltipElement={tooltipElement}
          />
        ) : (
          <MemoLineChart
            data={seriesPoints}
            yDomain={yDomain}
            tooltipElement={tooltipElement}
            latestLivePoint={latestLivePoint}
          />
        )}
      </div>

      {/* Footer note & plotted point count */}
      <div className="flex flex-wrap items-center justify-between text-[10px] font-mono text-slate-400 px-1">
        <span>
          Source: {liveQuote?.provider || chartMeta?.provider || assetDetail?.source_provider} • Prices may be delayed. For education only.
        </span>
        <span data-testid="asset-chart-point-count" data-range={chartMeta?.range || ''}>
          {loadingRange ? `Loading ${selectedRange}...` : `${seriesPoints.length} points`}
          {!loadingRange && liveAppendCount > 0 ? ` (+${liveAppendCount} live)` : ''}
        </span>
      </div>
    </div>
  );
}
