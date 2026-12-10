import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  Percent,
  TrendingDown,
  Layers,
  Sparkles,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import RiskBadge from '../components/RiskBadge';
import DataSourceBadge from '../components/DataSourceBadge';
import { HowToReadPanel, InfoTooltip, StatusChip } from '../components/HelpUI';
import { getStatusChip, METRIC_EXPLANATIONS, PAGE_GUIDES } from '../config/uiExplanations';
import { api } from '../services/api';
import { formatMoney } from '../utils/formatters';

export default function RiskAnalysisView({
  currentPortfolio,
  savedSimulations,
  onSelectPortfolio,
  onAskAI
}) {
  const [riskData, setRiskData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!currentPortfolio || !currentPortfolio.allocations || currentPortfolio.allocations.length === 0) {
      return;
    }

    const fetchAnalysis = async () => {
      setLoading(true);
      setError(null);
      try {
        const payload = {
          initial_amount: currentPortfolio.initial_amount || 100000,
          currency: currentPortfolio.currency || 'INR',
          items: currentPortfolio.allocations.map((a) => ({
            symbol: a.symbol,
            weight_pct: a.weight_pct
          }))
        };
        const res = await api.analyzePortfolioRisk(payload);
        setRiskData(res);
      } catch (err) {
        console.error(err);
        setError(err.message || 'Error analyzing portfolio risk.');
      } finally {
        setLoading(false);
      }
    };

    fetchAnalysis();
  }, [currentPortfolio]);

  if (loading) {
    return (
      <div className="h-96 flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
        <p className="text-xs text-slate-400">Computing multi-asset covariance &amp; risk via NumPy...</p>
      </div>
    );
  }

  const metrics = riskData?.metrics || currentPortfolio?.metrics || {};
  const contributions = riskData?.asset_contributions || [];
  const corr = riskData?.correlation_matrix || { symbols: [], matrix: [] };
  const baseCcy = currentPortfolio?.currency || 'INR';

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-navy-900 to-slate-900 border border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase font-bold tracking-wider text-cyan-400 font-mono">Quantitative Engine</span>
            <RiskBadge level={metrics.risk_category} />
            <DataSourceBadge dataSource={riskData?.has_synthetic_data ? 'synthetic' : 'real'} />
          </div>
          <h2 className="text-xl font-bold text-slate-100 mt-1">
            Multi-Asset Risk &amp; Correlation Analytics
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Analyzing <strong>{currentPortfolio?.name || 'Active Portfolio'}</strong> across covariance variance, Pearson correlation, VaR (95%), and HHI concentration.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {savedSimulations && savedSimulations.length > 1 && onSelectPortfolio && (
            <select
              value={currentPortfolio?.id || ''}
              onChange={(e) => {
                const chosen = savedSimulations.find((s) => String(s.id) === e.target.value);
                if (chosen) onSelectPortfolio(chosen);
              }}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              {savedSimulations.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          )}

          <button
            onClick={() => onAskAI(`Explain the multi-asset risk metrics of '${currentPortfolio?.name}': Volatility ${metrics.annualized_volatility}%, VaR ${metrics.var_95}%, HHI ${metrics.herfindahl_index}.`, { portfolio: currentPortfolio })}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 text-violet-300 border border-[#7C3AED]/40 text-xs font-semibold transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            <span>Ask AI to Interpret Risk</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300">
          {error}
        </div>
      )}

      <HowToReadPanel guide={PAGE_GUIDES.risk} />

      {/* Quantitative Risk Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card rounded-2xl p-5 border border-slate-800">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-300 mb-1">
            <span className="flex items-center gap-1.5">
              <span className="uppercase font-semibold tracking-wider">Annualized Volatility</span>
              <InfoTooltip
                definition={METRIC_EXPLANATIONS.volatility.definition}
                hint={METRIC_EXPLANATIONS.volatility.hint}
                testId="risk-tooltip-volatility"
              />
            </span>
            <StatusChip {...(() => {
              const c = getStatusChip('annualized_volatility', metrics.annualized_volatility);
              return { status: c.label, tone: c.tone, rule: c.rule };
            })()} />
          </div>
          <span className="text-2xl font-bold font-mono text-slate-100">{metrics.annualized_volatility}%</span>
          <div className="mt-3 w-full bg-slate-800 h-2 rounded-full overflow-hidden">
            <div
              className={`h-full ${metrics.annualized_volatility > 25 ? 'bg-rose-500' : metrics.annualized_volatility > 15 ? 'bg-amber-500' : 'bg-emerald-500'}`}
              style={{ width: `${Math.min(100, (metrics.annualized_volatility / 40) * 100)}%` }}
            />
          </div>
          <span className="text-[11px] text-slate-400 block mt-2">
            {METRIC_EXPLANATIONS.volatility.plain}
          </span>
        </div>

        <div className="glass-card rounded-2xl p-5 border border-slate-800">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-300 mb-1">
            <span className="flex items-center gap-1.5">
              <span className="uppercase font-semibold tracking-wider">1-Day VaR (95%)</span>
              <InfoTooltip
                definition={METRIC_EXPLANATIONS.var_95.definition}
                hint={METRIC_EXPLANATIONS.var_95.hint}
                testId="risk-tooltip-var95"
              />
            </span>
            <StatusChip {...(() => {
              const c = getStatusChip('var_95', metrics.var_95);
              return { status: c.label, tone: c.tone, rule: c.rule };
            })()} />
          </div>
          <span className="text-2xl font-bold font-mono text-rose-400">{metrics.var_95}%</span>
          <span className="text-xs font-mono text-slate-300 block mt-1">
            ≈ {formatMoney(riskData?.var_95_amount || 0, baseCcy)} Virtual Capital
          </span>
          <span className="text-[11px] text-slate-400 block mt-2">
            {METRIC_EXPLANATIONS.var_95.plain}
          </span>
        </div>

        <div className="glass-card rounded-2xl p-5 border border-slate-800">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-300 mb-1">
            <span className="flex items-center gap-1.5">
              <span className="uppercase font-semibold tracking-wider">Concentration (HHI)</span>
              <InfoTooltip
                definition={METRIC_EXPLANATIONS.hhi.definition}
                hint={METRIC_EXPLANATIONS.hhi.hint}
                testId="risk-tooltip-hhi"
              />
            </span>
            <StatusChip {...(() => {
              const c = getStatusChip('herfindahl_index', metrics.herfindahl_index);
              return { status: c.label, tone: c.tone, rule: c.rule };
            })()} />
          </div>
          <span className="text-2xl font-bold font-mono text-slate-100">{metrics.herfindahl_index}</span>
          <span className="text-xs font-semibold text-emerald-400 block mt-1">
            {riskData?.concentration_level || 'Well Diversified'} (Score: {metrics.diversification_score}/100)
          </span>
          <span className="text-[11px] text-slate-400 block mt-2">
            {METRIC_EXPLANATIONS.hhi.plain}
          </span>
        </div>

        <div className="glass-card rounded-2xl p-5 border border-slate-800">
          <div className="flex items-center justify-between gap-1 text-xs text-slate-300 mb-1">
            <span className="flex items-center gap-1.5">
              <span className="uppercase font-semibold tracking-wider">Sharpe Ratio</span>
              <InfoTooltip
                definition={METRIC_EXPLANATIONS.sharpe_ratio.definition}
                hint={METRIC_EXPLANATIONS.sharpe_ratio.hint}
                testId="risk-tooltip-sharpe"
              />
            </span>
            <StatusChip {...(() => {
              const c = getStatusChip('sharpe_ratio', metrics.sharpe_ratio);
              return { status: c.label, tone: c.tone, rule: c.rule };
            })()} />
          </div>
          <span className="text-2xl font-bold font-mono text-emerald-400">{metrics.sharpe_ratio}</span>
          <span className="text-xs text-slate-300 block mt-1">
            Benchmark Rf: 6.50%
          </span>
          <span className="text-[11px] text-slate-400 block mt-2">
            {METRIC_EXPLANATIONS.sharpe_ratio.plain}
          </span>
        </div>
      </div>

      {/* Risk Contribution & Explanation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-card rounded-2xl p-5 border border-slate-800 flex flex-col justify-between">
          <div className="mb-2">
            <h3 className="text-sm font-semibold text-slate-200">Capital Weight vs. Marginal Risk Contribution</h3>
            <p className="text-xs text-slate-400">Identifies which asset classes drive total portfolio variance</p>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%" debounce={120}>
              <BarChart data={contributions} layout="vertical" margin={{ left: 20, right: 20, top: 10, bottom: 10 }}>
                <XAxis type="number" stroke="#475569" fontSize={11} domain={[0, 'auto']} />
                <YAxis dataKey="symbol" type="category" stroke="#94a3b8" fontSize={11} width={90} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px' }}
                  formatter={(val, name) => [`${val}%`, name === 'weight_pct' ? 'Capital Weight' : 'Risk Contribution']}
                />
                <Bar dataKey="weight_pct" name="Capital Weight" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                <Bar dataKey="risk_contribution_pct" name="Risk Contribution" fill="#f43f5e" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex items-center justify-center gap-6 text-xs mt-2 text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-blue-500 rounded-sm" />
              Capital Allocation (%)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-rose-500 rounded-sm" />
              Risk Contribution (%)
            </span>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-5 border border-slate-800 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-slate-200">Calculated Quantitative Interpretation</h3>
            </div>

            <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300 leading-relaxed space-y-3">
              <p>{riskData?.risk_explanation || 'Comprehensive quantitative risk analysis is computed over aligned multi-asset returns.'}</p>

              {contributions.length > 0 && (
                <div className="pt-2 border-t border-slate-800/80 space-y-1">
                  <span className="font-semibold text-slate-200 block mb-1">Per-Asset Individual Risk &amp; Contribution:</span>
                  {contributions.map((c) => (
                    <div key={c.symbol} className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>{c.symbol} <span className="font-sans text-slate-500">({c.category})</span></span>
                      <span>Indiv Vol: {c.volatility_individual}% | Risk Share: <strong className="text-rose-300">{c.risk_contribution_pct}%</strong></span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
            <p>
              <strong>Synthetic Data Caveat:</strong> All volatilities, correlations, and VaR estimates are derived from synthetic educational datasets.
            </p>
          </div>
        </div>
      </div>

      {/* Pearson Correlation Heatmap */}
      <div className="glass-card rounded-2xl p-5 border border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-200">Cross-Asset Correlation Matrix (Pearson)</h3>
            <p className="text-xs text-slate-400">
              Shows how Indian Stocks, US Stocks, Gold, Mutual Funds, Forex, and Crypto co-move (-1.0 to +1.0)
            </p>
          </div>
        </div>

        {corr.symbols.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-center border-collapse">
              <thead>
                <tr>
                  <th className="p-2 text-left font-mono text-slate-400">Asset</th>
                  {corr.symbols.map((sym) => (
                    <th key={sym} className="p-2 font-mono font-bold text-slate-300">{sym}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {corr.matrix.map((row, rIdx) => (
                  <tr key={corr.symbols[rIdx]} className="border-t border-slate-800/60">
                    <td className="p-2 text-left font-mono font-bold text-slate-300">
                      {corr.symbols[rIdx]}
                    </td>
                    {row.map((val, cIdx) => {
                      let cellStyle = 'bg-slate-900 text-slate-300';
                      if (rIdx === cIdx) {
                        cellStyle = 'bg-slate-800/80 font-bold text-slate-100';
                      } else if (val < 0.15) {
                        cellStyle = 'bg-emerald-950/70 text-emerald-300 font-semibold';
                      } else if (val > 0.65) {
                        cellStyle = 'bg-rose-950/70 text-rose-300 font-semibold';
                      } else {
                        cellStyle = 'bg-sky-950/50 text-sky-200';
                      }
                      return (
                        <td key={cIdx} className={`p-2.5 font-mono ${cellStyle}`}>
                          {Number(val).toFixed(2)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="h-32 flex items-center justify-center text-xs text-slate-500">
            Add at least two assets to view the correlation matrix.
          </div>
        )}
      </div>
    </div>
  );
}
