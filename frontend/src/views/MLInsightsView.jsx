import React, { useState, useEffect } from 'react';
import {
  Cpu,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  XCircle,
  Layers,
  Activity,
  Database,
  BookOpen
} from 'lucide-react';
import {
  ScatterChart,
  Scatter,
  ZAxis,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell
} from 'recharts';
import DataSourceBadge from '../components/DataSourceBadge';
import { api } from '../services/api';

const CLUSTER_COLORS = {
  'Lower risk': '#10B981',
  'Moderate risk': '#F59E0B',
  'Higher risk': '#F43F5E'
};

export default function MLInsightsView({ assets = [], onAskAI }) {
  const [clustersData, setClustersData] = useState(null);
  const [clustersLoading, setClustersLoading] = useState(true);
  const [clustersError, setClustersError] = useState('');

  const [selectedSymbol, setSelectedSymbol] = useState('RELIANCE');
  const [forecastData, setForecastData] = useState(null);
  const [forecastLoading, setForecastLoading] = useState(true);
  const [forecastError, setForecastError] = useState('');

  const [allForecastData, setAllForecastData] = useState(null);
  const [allForecastLoading, setAllForecastLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      setClustersLoading(true);
      setAllForecastLoading(true);
      setClustersError('');
      try {
        const [clustersRes, allFcRes] = await Promise.all([
          api.getMLRiskClusters(),
          api.getMLVolatilityForecastAll().catch(() => null)
        ]);
        if (active) {
          setClustersData(clustersRes);
          setAllForecastData(allFcRes);
        }
      } catch (err) {
        if (active) setClustersError(err.message || 'Failed to compute ML risk clusters.');
      } finally {
        if (active) {
          setClustersLoading(false);
          setAllForecastLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedSymbol) return;
    let active = true;
    (async () => {
      setForecastLoading(true);
      setForecastError('');
      try {
        const res = await api.getMLVolatilityForecast(selectedSymbol);
        if (active) setForecastData(res);
      } catch (err) {
        if (active) setForecastError(err.message || 'Failed to compute volatility forecast.');
      } finally {
        if (active) setForecastLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedSymbol]);

  const scatterPoints = clustersData?.assets || [];
  const lowerCluster = scatterPoints.filter((a) => a.cluster_label === 'Lower risk');
  const moderateCluster = scatterPoints.filter((a) => a.cluster_label === 'Moderate risk');
  const higherCluster = scatterPoints.filter((a) => a.cluster_label === 'Higher risk');

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-[#0B1914] via-[#131126] to-[#1A1033] border border-[#7C3AED]/40">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs uppercase font-bold tracking-wider text-violet-300 font-mono">
              <Cpu className="w-4 h-4 text-[#7C3AED]" />
              scikit-learn Quantitative ML
            </span>
            <DataSourceBadge
              dataSource={clustersData?.data_source || 'real'}
              provider={`${clustersData?.included_count || 0} Real Assets`}
            />
          </div>
          <h2 className="text-xl font-bold text-slate-100 mt-1">
            ML Insights: Risk Clustering &amp; Volatility Forecasting
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Unsupervised K-Means clustering on standardized risk metrics and walk-forward Ridge regression evaluated against a naive persistence baseline.
          </p>
        </div>

        <button
          onClick={() =>
            onAskAI(
              `Explain my ML Insights results: K-Means k=${clustersData?.chosen_k || 3} clustering (${clustersData?.included_count || 0} real assets) and ${selectedSymbol} 21-day volatility forecast (Model MAE ${forecastData?.metrics?.model_mae ?? 'N/A'}% vs Baseline MAE ${forecastData?.metrics?.baseline_mae ?? 'N/A'}%).`
            )
          }
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7C3AED] hover:bg-violet-500 text-white text-xs font-semibold transition-colors shadow-md shadow-[#7C3AED]/30 shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Ask AI About ML</span>
        </button>
      </div>

      {/* Mandatory Safety & Non-Advisory Note */}
      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2.5 text-xs text-amber-200">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
        <span data-testid="ml-educational-note" className="font-medium">
          Educational ML models trained on historical data. Not predictions you can rely on and not financial advice.
        </span>
      </div>

      {/* Plain-Language "How to read this" Guide */}
      <section
        data-testid="ml-how-to-read-panel"
        className="glass-card rounded-2xl p-5 border border-[#7C3AED]/30 bg-[#0B1914]/90 space-y-3"
      >
        <div className="flex items-center gap-2 border-b border-emerald-950 pb-2.5">
          <BookOpen className="w-4 h-4 text-[#7C3AED]" />
          <h3 className="text-sm font-bold text-slate-100">How to read this</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#07110D]/80 border border-emerald-950 space-y-1">
            <span className="font-bold text-violet-300 block">K-Means Clustering</span>
            <p className="text-slate-400 leading-relaxed">
              Automatically groups assets that behaved similarly (return, volatility, max drop, Nifty link) into Lower, Moderate, and Higher risk buckets.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#07110D]/80 border border-emerald-950 space-y-1">
            <span className="font-bold text-violet-300 block">Silhouette Score</span>
            <p className="text-slate-400 leading-relaxed">
              Rates how neatly separated the risk groups are from -1 to +1 (higher means tighter, clearer clusters), tested for k = 2 to 6.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#07110D]/80 border border-emerald-950 space-y-1">
            <span className="font-bold text-violet-300 block">Ridge Regression</span>
            <p className="text-slate-400 leading-relaxed">
              A linear forecasting model that blends past volatility, return, and drawdown signals while shrinking noisy weights so it does not overfit.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#07110D]/80 border border-emerald-950 space-y-1">
            <span className="font-bold text-violet-300 block">Naive Baseline</span>
            <p className="text-slate-400 leading-relaxed">
              The simplest benchmark: &ldquo;next month&apos;s volatility equals last month&apos;s volatility.&rdquo; An ML model only adds value when it beats this rule.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#07110D]/80 border border-emerald-950 space-y-1">
            <span className="font-bold text-violet-300 block">MAE (Mean Absolute Error)</span>
            <p className="text-slate-400 leading-relaxed">
              The average forecast mistake in volatility percentage points (lower is better). Treats every miss equally.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#07110D]/80 border border-emerald-950 space-y-1">
            <span className="font-bold text-violet-300 block">RMSE (Root Mean Squared Error)</span>
            <p className="text-slate-400 leading-relaxed">
              Similar to MAE, but squares errors first so big forecast misses count more heavily (lower is better).
            </p>
          </div>
        </div>
      </section>

      {/* FEATURE 1: ASSET RISK CLUSTERS (K-MEANS) */}
      <section className="glass-card rounded-2xl p-5 border border-[#7C3AED]/35 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-950 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#7C3AED]" />
              <h3 className="text-base font-bold text-slate-100">
                1. Asset Risk Clusters (StandardScaler + K-Means)
              </h3>
              <DataSourceBadge dataSource={clustersData?.data_source || 'real'} compact />
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Trained strictly on real historical data using Annualized Return, Annualized Volatility (252d / 260d / 365d), Max Drawdown, and Nifty 50 Correlation.
            </p>
          </div>

          {clustersData && (
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="px-2.5 py-1 rounded-lg bg-[#7C3AED]/20 text-violet-200 border border-[#7C3AED]/40">
                Chosen k = {clustersData.chosen_k}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-[#07110D] text-slate-300 border border-emerald-900/60">
                Silhouette Best k = {clustersData.silhouette_optimal_k}
              </span>
            </div>
          )}
        </div>

        {clustersLoading ? (
          <div className="h-56 flex items-center justify-center text-xs text-slate-400">
            Running K-Means clustering and silhouette checks...
          </div>
        ) : clustersError ? (
          <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300">
            {clustersError}
          </div>
        ) : (
          <>
            {/* Silhouette Scores k = 2..6 + Selection Rationale */}
            <div className="p-3.5 rounded-xl bg-[#07110D]/80 border border-[#7C3AED]/25 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-violet-300">
                  Silhouette Score Selection (k = 2 to 6)
                </span>
                <span className="text-[11px] text-slate-400 font-mono">
                  {clustersData?.selection_rationale}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono" data-testid="silhouette-scores-grid">
                {(clustersData?.silhouette_scores || []).map((item) => {
                  const isBest = item.k === clustersData.silhouette_optimal_k;
                  const isChosen = item.k === clustersData.chosen_k;
                  return (
                    <div
                      key={item.k}
                      className={`p-2.5 rounded-xl border text-center ${
                        isChosen
                          ? 'bg-[#7C3AED]/20 border-[#7C3AED]/60 text-violet-200'
                          : isBest
                            ? 'bg-[#10B981]/10 border-[#10B981]/40 text-emerald-300'
                            : 'bg-[#0B1914] border-emerald-950 text-slate-300'
                      }`}
                    >
                      <span className="text-[10px] uppercase block text-slate-400">
                        k = {item.k} {isChosen ? '(Used)' : isBest ? '(Peak)' : ''}
                      </span>
                      <span className="text-sm font-bold">{item.silhouette_score}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3 Cluster Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(clustersData?.clusters || []).map((cl) => {
                const color = CLUSTER_COLORS[cl.label] || '#7C3AED';
                return (
                  <div
                    key={cl.cluster_id}
                    className="p-4 rounded-xl bg-[#07110D]/80 border border-emerald-900/50 space-y-2"
                    style={{ borderColor: `${color}55` }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider" style={{ color }}>
                        {cl.label}
                      </span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#0B1914] text-slate-300 border border-emerald-950">
                        {cl.count} assets
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs font-mono pt-1">
                      <div>
                        <span className="text-[10px] text-slate-500 block">Avg Vol</span>
                        <span className="font-bold text-slate-100">{cl.avg_volatility}%</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">Avg Return</span>
                        <span className="font-bold text-slate-100">{cl.avg_return}%</span>
                      </div>
                    </div>
                    <p className="text-[11px] font-mono text-slate-400 truncate" title={cl.symbols.join(', ')}>
                      {cl.symbols.join(', ') || '—'}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* 2D Scatter Chart: Volatility vs Return */}
            <div className="p-4 rounded-xl bg-[#07110D]/70 border border-emerald-950 space-y-3" data-testid="ml-cluster-scatter-chart">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                  Cluster Scatter Plot: Annualized Volatility (%) vs Annualized Return (%)
                </h4>
                <div className="flex items-center gap-4 text-[11px] font-mono">
                  <span className="flex items-center gap-1.5 text-[#10B981]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#10B981]" /> Lower risk
                  </span>
                  <span className="flex items-center gap-1.5 text-amber-400">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Moderate risk
                  </span>
                  <span className="flex items-center gap-1.5 text-rose-400">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Higher risk
                  </span>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%" debounce={120}>
                  <ScatterChart margin={{ top: 10, right: 20, bottom: 20, left: 10 }}>
                    <CartesianGrid stroke="#1B3B2F" strokeDasharray="3 3" />
                    <XAxis
                      type="number"
                      dataKey="annualized_volatility"
                      name="Volatility"
                      unit="%"
                      stroke="#64748b"
                      fontSize={11}
                      label={{ value: 'Annualized Volatility (%)', position: 'insideBottom', offset: -10, fill: '#94a3b8', fontSize: 11 }}
                    />
                    <YAxis
                      type="number"
                      dataKey="annualized_return"
                      name="Return"
                      unit="%"
                      stroke="#64748b"
                      fontSize={11}
                      label={{ value: 'Annualized Return (%)', angle: -90, position: 'insideLeft', fill: '#94a3b8', fontSize: 11 }}
                    />
                    <ZAxis range={[90, 90]} />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      contentStyle={{ backgroundColor: '#0B1914', borderColor: '#7C3AED', borderRadius: '10px', fontSize: '11px' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const pt = payload[0].payload;
                        return (
                          <div className="p-2.5 rounded-xl bg-[#0B1914] border border-[#7C3AED]/60 text-xs shadow-xl space-y-1">
                            <div className="font-mono font-bold text-slate-100">
                              {pt.symbol} <span className="text-slate-400 font-normal">({pt.category})</span>
                            </div>
                            <div className="text-[11px] font-semibold" style={{ color: CLUSTER_COLORS[pt.cluster_label] }}>
                              {pt.cluster_label}
                            </div>
                            <div className="font-mono text-[11px] text-slate-300">
                              Vol: {pt.annualized_volatility}% | Return: {pt.annualized_return}%
                            </div>
                            <div className="font-mono text-[11px] text-slate-400">
                              MDD: {pt.max_drawdown}% | Nifty Corr: {pt.nifty_correlation}
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Scatter name="Lower risk" data={lowerCluster} fill="#10B981">
                      {lowerCluster.map((entry) => (
                        <Cell key={entry.symbol} fill="#10B981" />
                      ))}
                    </Scatter>
                    <Scatter name="Moderate risk" data={moderateCluster} fill="#F59E0B">
                      {moderateCluster.map((entry) => (
                        <Cell key={entry.symbol} fill="#F59E0B" />
                      ))}
                    </Scatter>
                    <Scatter name="Higher risk" data={higherCluster} fill="#F43F5E">
                      {higherCluster.map((entry) => (
                        <Cell key={entry.symbol} fill="#F43F5E" />
                      ))}
                    </Scatter>
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Cluster Membership Table Underneath */}
            <div className="overflow-x-auto" data-testid="ml-cluster-table">
              <table className="w-full text-left text-xs">
                <thead className="text-[11px] uppercase font-mono text-slate-400 border-b border-emerald-950">
                  <tr>
                    <th className="py-2.5 px-3">Asset</th>
                    <th className="py-2.5 px-3">Class</th>
                    <th className="py-2.5 px-3">Cluster</th>
                    <th className="py-2.5 px-3">Ann. Return</th>
                    <th className="py-2.5 px-3">Ann. Volatility</th>
                    <th className="py-2.5 px-3">Max Drawdown</th>
                    <th className="py-2.5 px-3">Nifty 50 Corr</th>
                    <th className="py-2.5 px-3">Days / Calendar / Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-950/60 font-mono">
                  {scatterPoints.map((row) => {
                    const color = CLUSTER_COLORS[row.cluster_label] || '#7C3AED';
                    return (
                      <tr key={row.symbol} className="hover:bg-emerald-950/20">
                        <td className="py-2.5 px-3 font-bold text-slate-100">
                          {row.symbol}
                          <span className="font-sans font-normal text-[11px] text-slate-400 block">{row.name}</span>
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-300">{row.category}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
                            style={{ color, borderColor: `${color}55`, backgroundColor: `${color}15` }}
                          >
                            {row.cluster_label}
                          </span>
                        </td>
                        <td className={`py-2.5 px-3 ${row.annualized_return >= 0 ? 'text-[#10B981]' : 'text-rose-400'}`}>
                          {row.annualized_return >= 0 ? '+' : ''}{row.annualized_return}%
                        </td>
                        <td className="py-2.5 px-3 text-amber-300">{row.annualized_volatility}%</td>
                        <td className="py-2.5 px-3 text-rose-400">{row.max_drawdown}%</td>
                        <td className="py-2.5 px-3 text-slate-200">{row.nifty_correlation}</td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-400">
                          <span className="text-slate-200">{row.days_available ?? row.data_points} days</span> • {row.trading_days_per_year}d • <DataSourceBadge dataSource={row.data_source} compact />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Excluded Synthetic Series List (if any) */}
            {clustersData?.excluded_assets && clustersData.excluded_assets.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2" data-testid="ml-excluded-assets">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                  <Database className="w-4 h-4" />
                  <span>Excluded Synthetic Assets ({clustersData.excluded_assets.length})</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {clustersData.excluded_assets.map((ex) => (
                    <span
                      key={ex.symbol}
                      className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-[#07110D] border border-amber-500/40 text-amber-200"
                    >
                      {ex.symbol} — Excluded (Demo data)
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* FEATURE 2: VOLATILITY FORECAST (WALK-FORWARD RIDGE VS NAIVE BASELINE) */}
      <section className="glass-card rounded-2xl p-5 border border-[#7C3AED]/35 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-emerald-950 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#7C3AED]" />
              <h3 className="text-base font-bold text-slate-100">
                2. Volatility Forecast (Next 21 Trading Days • Walk-Forward)
              </h3>
              {forecastData && <DataSourceBadge dataSource={forecastData.data_source} compact />}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Chronological expanding-window Ridge Regression (21d/63d/126d volatility, 21d return, 63d drawdown) vs Naive Persistence Baseline.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className="text-xs text-slate-400 font-medium">Asset:</label>
            <select
              value={selectedSymbol}
              onChange={(e) => setSelectedSymbol(e.target.value)}
              data-testid="forecast-asset-select"
              className="bg-[#07110D] border border-[#7C3AED]/45 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-[#7C3AED]"
            >
              {(assets.length > 0 ? assets : [{ symbol: 'RELIANCE', name: 'Reliance Industries', data_source: 'real' }]).map((a) => (
                <option key={a.symbol} value={a.symbol}>
                  {a.symbol} — {a.name} ({a.data_source === 'real' ? 'Live' : 'Demo - Excluded'})
                </option>
              ))}
            </select>
          </div>
        </div>

        {forecastLoading ? (
          <div className="h-56 flex items-center justify-center text-xs text-slate-400">
            Running chronological walk-forward validation for {selectedSymbol}...
          </div>
        ) : forecastError ? (
          <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300">
            {forecastError}
          </div>
        ) : forecastData?.excluded ? (
          <div className="p-5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 flex items-start gap-3">
            <DataSourceBadge dataSource={forecastData.data_source} />
            <div>
              <strong className="block text-sm text-amber-300 mb-1">
                {forecastData.symbol} Excluded from ML Training
              </strong>
              <p>{forecastData.reason}</p>
            </div>
          </div>
        ) : forecastData?.status !== 'ok' ? (
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-300">
            {forecastData?.reason || 'Insufficient real data points for walk-forward evaluation.'}
          </div>
        ) : (
          <>
            {/* Honest Verdict Banner */}
            <div
              data-testid="forecast-baseline-verdict"
              className={`p-4 rounded-xl border flex items-start gap-3 text-xs ${
                forecastData.metrics.beats_baseline
                  ? 'bg-[#10B981]/10 border-[#10B981]/40 text-emerald-200'
                  : 'bg-[#7C3AED]/15 border-[#7C3AED]/50 text-violet-200'
              }`}
            >
              {forecastData.metrics.beats_baseline ? (
                <CheckCircle2 className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-5 h-5 text-violet-300 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <span className="font-bold text-sm block text-slate-100">
                  {forecastData.metrics.beats_baseline
                    ? 'Model Beat Naive Baseline on Test Set'
                    : 'Model Did Not Beat Naive Baseline on Test Set'}
                </span>
                <p>{forecastData.comparison_verdict}</p>
              </div>
            </div>

            {/* MAE / RMSE / Validation Split Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 font-mono" data-testid="forecast-metrics-grid">
              <div className="p-3.5 rounded-xl bg-[#07110D]/80 border border-[#7C3AED]/40">
                <span className="text-[10px] text-slate-400 uppercase block">Ridge Model MAE</span>
                <span className="text-lg font-bold text-violet-300 mt-1 block">
                  {forecastData.metrics.model_mae}%
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#07110D]/80 border border-emerald-900/60">
                <span className="text-[10px] text-slate-400 uppercase block">Baseline MAE</span>
                <span className="text-lg font-bold text-slate-200 mt-1 block">
                  {forecastData.metrics.baseline_mae}%
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#07110D]/80 border border-[#7C3AED]/40">
                <span className="text-[10px] text-slate-400 uppercase block">Ridge Model RMSE</span>
                <span className="text-lg font-bold text-violet-300 mt-1 block">
                  {forecastData.metrics.model_rmse}%
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#07110D]/80 border border-emerald-900/60">
                <span className="text-[10px] text-slate-400 uppercase block">Baseline RMSE</span>
                <span className="text-lg font-bold text-slate-200 mt-1 block">
                  {forecastData.metrics.baseline_rmse}%
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-[#07110D]/80 border border-[#10B981]/30 col-span-2 lg:col-span-1">
                <span className="text-[10px] text-slate-400 uppercase block">Next 21d Estimate</span>
                <span className="text-lg font-bold text-[#10B981] mt-1 block">
                  {forecastData.latest_estimate.predicted_next_21d_vol}%
                </span>
                <span className="text-[10px] text-slate-400">
                  Current: {forecastData.latest_estimate.current_21d_vol}%
                </span>
              </div>
            </div>

            {/* Predicted vs Actual Volatility Chart */}
            <div className="p-4 rounded-xl bg-[#07110D]/70 border border-emerald-950 space-y-3" data-testid="ml-forecast-chart">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                    Walk-Forward Test Period: Predicted vs Actual Next-21-Day Volatility ({forecastData.symbol})
                  </h4>
                  <span className="text-[11px] font-mono text-slate-400">
                    Train: {forecastData.train_period.start} → {forecastData.train_period.end} ({forecastData.train_period.initial_rows} rows) | Test: {forecastData.test_period.start} → {forecastData.test_period.end} ({forecastData.test_period.test_rows} walk-forward steps) | History: {forecastData.days_available} days
                  </span>
                </div>

                <div className="flex items-center gap-4 text-[11px] font-mono">
                  <span className="flex items-center gap-1.5 text-[#10B981]">
                    <span className="w-3 h-0.5 bg-[#10B981]" /> Actual Vol
                  </span>
                  <span className="flex items-center gap-1.5 text-violet-300">
                    <span className="w-3 h-0.5 bg-[#7C3AED]" /> Ridge Predicted
                  </span>
                  <span className="flex items-center gap-1.5 text-amber-300">
                    <span className="w-3 h-0.5 bg-amber-400" /> Naive Baseline
                  </span>
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%" debounce={120}>
                  <LineChart data={forecastData.test_series || []}>
                    <CartesianGrid stroke="#1B3B2F" strokeDasharray="3 3" />
                    <XAxis dataKey="date" stroke="#64748b" fontSize={10} tickLine={false} />
                    <YAxis stroke="#64748b" fontSize={11} tickLine={false} unit="%" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0B1914', borderColor: '#7C3AED', borderRadius: '10px', fontSize: '11px' }}
                      formatter={(val, name) => [`${val}%`, name]}
                    />
                    <Line type="monotone" dataKey="actual_vol" name="Actual Vol" stroke="#10B981" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="predicted_vol" name="Ridge Predicted" stroke="#7C3AED" strokeWidth={2.5} dot={false} />
                    <Line type="monotone" dataKey="baseline_vol" name="Naive Baseline" stroke="#F59E0B" strokeWidth={1.8} strokeDasharray="4 4" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </>
        )}

        {/* All-18-Asset Volatility Forecast Summary Table */}
        <div className="pt-4 border-t border-emerald-950 space-y-3" data-testid="ml-all-forecast-table">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-100">
                All 18 Assets: Walk-Forward Forecast vs Naive Baseline Summary
              </h4>
              <p className="text-xs text-slate-400">
                Click any asset row to inspect its detailed test-period chart above.
              </p>
            </div>

            {allForecastData && (
              <div
                data-testid="ml-all-forecast-summary"
                className="flex flex-wrap items-center gap-2 text-xs font-mono"
              >
                <span className="px-3 py-1.5 rounded-xl bg-[#7C3AED]/20 text-violet-200 border border-[#7C3AED]/45 font-bold">
                  Beat Baseline: {allForecastData.beat_baseline_count} / {allForecastData.evaluated_count} assets
                </span>
                {allForecastData.excluded_count > 0 && (
                  <span className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/35">
                    {allForecastData.excluded_count} Excluded (Synthetic)
                  </span>
                )}
              </div>
            )}
          </div>

          {allForecastLoading ? (
            <div className="py-6 text-center text-xs text-slate-400">
              Evaluating walk-forward volatility forecasts across all 18 assets...
            </div>
          ) : allForecastData?.assets ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[11px] uppercase font-mono text-slate-400 border-b border-emerald-950">
                  <tr>
                    <th className="py-2.5 px-3">Asset</th>
                    <th className="py-2.5 px-3">Class</th>
                    <th className="py-2.5 px-3">History Days</th>
                    <th className="py-2.5 px-3">Model MAE</th>
                    <th className="py-2.5 px-3">Baseline MAE</th>
                    <th className="py-2.5 px-3">Beat Baseline?</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-950/60 font-mono">
                  {allForecastData.assets.map((row) => {
                    const isSelected = row.symbol === selectedSymbol;
                    return (
                      <tr
                        key={row.symbol}
                        onClick={() => setSelectedSymbol(row.symbol)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#7C3AED]/15' : 'hover:bg-emerald-950/25'
                        }`}
                      >
                        <td className="py-2.5 px-3 font-bold text-slate-100">
                          {row.symbol}
                          <span className="font-sans font-normal text-[11px] text-slate-400 block">{row.name}</span>
                        </td>
                        <td className="py-2.5 px-3 font-sans text-slate-300">{row.category}</td>
                        <td className="py-2.5 px-3 text-slate-200">
                          {row.days_available} days
                          <span className="ml-2">
                            <DataSourceBadge dataSource={row.data_source} compact />
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-violet-300 font-bold">
                          {row.model_mae != null ? `${row.model_mae}%` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">
                          {row.baseline_mae != null ? `${row.baseline_mae}%` : '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          {row.excluded ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35">
                              Excluded (Demo)
                            </span>
                          ) : row.status !== 'ok' ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                              Insufficient
                            </span>
                          ) : row.beats_baseline ? (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/35">
                              Yes
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/35">
                              No
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-rose-950/40 text-xs text-rose-300">
              Could not load 18-asset summary table.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
