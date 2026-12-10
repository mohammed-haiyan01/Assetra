import React, { useState, useEffect } from 'react';
import {
  GitCompare,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Plus,
  Trash2
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import { api } from '../services/api';
import DataSourceBadge from '../components/DataSourceBadge';
import { CATEGORY_ORDER, formatMoney, formatNativeAssetPrice } from '../utils/formatters';

function ScenarioPortfolioEditor({
  title,
  setTitle,
  amount,
  setAmount,
  items,
  setItems,
  allAssets,
  accentColor
}) {
  const [selectedAdd, setSelectedAdd] = useState('');
  const sumWeights = items.reduce((acc, it) => acc + (parseFloat(it.weight_pct) || 0), 0);
  const isOk = Math.abs(sumWeights - 100) < 0.5;

  const autoBalance = () => {
    if (items.length === 0) return;
    if (sumWeights <= 0) {
      const eq = Math.round((100 / items.length) * 10) / 10;
      setItems(items.map((it, idx) => ({ ...it, weight_pct: idx === 0 ? parseFloat((100 - eq * (items.length - 1)).toFixed(1)) : eq })));
      return;
    }
    const factor = 100 / sumWeights;
    const norm = items.map((it) => ({ ...it, weight_pct: parseFloat((it.weight_pct * factor).toFixed(1)) }));
    const curSum = norm.reduce((s, it) => s + it.weight_pct, 0);
    norm[0].weight_pct = parseFloat((norm[0].weight_pct + (100 - curSum)).toFixed(1));
    setItems(norm);
  };

  const borderCls = accentColor === 'emerald' ? 'border-emerald-500/30' : 'border-purple-500/30';
  const dotCls = accentColor === 'emerald' ? 'bg-emerald-400' : 'bg-purple-400';
  const textCls = accentColor === 'emerald' ? 'text-emerald-400' : 'text-purple-400';

  return (
    <div className={`glass-card rounded-2xl p-5 border ${borderCls} space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className={`w-3 h-3 rounded-full shrink-0 ${dotCls}`} />
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="bg-transparent font-bold text-sm text-slate-100 border-b border-transparent hover:border-slate-700 focus:border-slate-500 focus:outline-none w-full"
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={`text-xs font-mono font-bold ${isOk ? textCls : 'text-amber-400'}`}>
            {sumWeights.toFixed(1)}%
          </span>
          {!isOk && (
            <button onClick={autoBalance} className="text-[11px] text-cyan-400 underline">
              Balance
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Virtual Capital (INR):</span>
        <input
          type="number"
          min="1000"
          step="5000"
          value={amount}
          onChange={(e) => setAmount(parseFloat(e.target.value) || 10000)}
          className="w-28 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-right font-mono text-slate-100"
        />
      </div>

      <div className="space-y-2 pt-1 max-h-60 overflow-y-auto pr-1">
        {items.map((it, idx) => {
          const assetInfo = (allAssets || []).find((a) => a.symbol === it.symbol);
          return (
            <div key={it.symbol} className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-950/60 border border-slate-800/80 gap-2">
              <div className="min-w-0">
                <span className="font-mono font-semibold text-slate-200">{it.symbol}</span>
                {assetInfo && (
                  <span className="text-[10px] text-slate-500 ml-1.5">({assetInfo.category})</span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={it.weight_pct}
                  onChange={(e) => {
                    const updated = [...items];
                    updated[idx].weight_pct = parseFloat(e.target.value) || 0;
                    setItems(updated);
                  }}
                  className="w-16 bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-right font-mono text-slate-100"
                />
                <span className="text-slate-400 font-mono">%</span>
                {items.length > 1 && (
                  <button
                    onClick={() => setItems(items.filter((x) => x.symbol !== it.symbol))}
                    className="p-1 text-slate-500 hover:text-rose-400"
                    title="Remove asset"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add any asset from the 6 asset classes */}
      <div className="flex items-center gap-2 pt-2 border-t border-slate-800/70">
        <select
          value={selectedAdd}
          onChange={(e) => setSelectedAdd(e.target.value)}
          className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
        >
          <option value="">Add asset across 6 classes...</option>
          {CATEGORY_ORDER.map((cat) => {
            const avail = (allAssets || []).filter((a) => a.category === cat && !items.some((it) => it.symbol === a.symbol));
            if (avail.length === 0) return null;
            return (
              <optgroup key={cat} label={cat}>
                {avail.map((a) => (
                  <option key={a.symbol} value={a.symbol}>
                    {a.symbol} — {a.name} ({formatNativeAssetPrice(a.current_price, a.currency)})
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
        <button
          onClick={() => {
            if (!selectedAdd) return;
            setItems([...items, { symbol: selectedAdd, weight_pct: 0 }]);
            setSelectedAdd('');
          }}
          disabled={!selectedAdd}
          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add</span>
        </button>
      </div>
    </div>
  );
}

export default function ScenarioComparisonView({ allAssets, onAskAI }) {
  const [presets, setPresets] = useState([]);
  const [selectedPresetId, setSelectedPresetId] = useState('global_6asset_vs_growth');

  const [portfolioAName, setPortfolioAName] = useState('Strategy A: 6-Asset Balanced');
  const [portfolioAAmount, setPortfolioAAmount] = useState(100000);
  const [portfolioAItems, setPortfolioAItems] = useState([
    { symbol: 'RELIANCE', weight_pct: 20 },
    { symbol: 'AAPL', weight_pct: 20 },
    { symbol: 'NIFTY50_INDEX', weight_pct: 20 },
    { symbol: 'GOLD_SGB', weight_pct: 20 },
    { symbol: 'USDINR', weight_pct: 10 },
    { symbol: 'BTC', weight_pct: 10 }
  ]);

  const [portfolioBName, setPortfolioBName] = useState('Strategy B: US Tech & Crypto Growth');
  const [portfolioBAmount, setPortfolioBAmount] = useState(100000);
  const [portfolioBItems, setPortfolioBItems] = useState([
    { symbol: 'NVDA', weight_pct: 35 },
    { symbol: 'MSFT', weight_pct: 25 },
    { symbol: 'BTC', weight_pct: 25 },
    { symbol: 'ETH', weight_pct: 15 }
  ]);

  const [comparisonResult, setComparisonResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    api.getScenarioPresets().then(setPresets).catch(console.error);
  }, []);

  const runComparison = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const payload = {
        title: `${portfolioAName} vs ${portfolioBName}`,
        portfolio_a_name: portfolioAName,
        portfolio_a_amount: portfolioAAmount,
        portfolio_a_items: portfolioAItems,
        portfolio_b_name: portfolioBName,
        portfolio_b_amount: portfolioBAmount,
        portfolio_b_items: portfolioBItems
      };

      const res = await api.compareScenarios(payload);
      setComparisonResult(res);
    } catch (err) {
      console.error(err);
      setErrorMsg(err.message || 'Comparison failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runComparison();
  }, []);

  const applyPreset = (preset) => {
    setSelectedPresetId(preset.id);
    setPortfolioAName(preset.portfolio_a.name);
    setPortfolioAAmount(preset.portfolio_a.amount);
    setPortfolioAItems(preset.portfolio_a.items);

    setPortfolioBName(preset.portfolio_b.name);
    setPortfolioBAmount(preset.portfolio_b.amount);
    setPortfolioBItems(preset.portfolio_b.items);

    api.compareScenarios({
      title: preset.title,
      portfolio_a_name: preset.portfolio_a.name,
      portfolio_a_amount: preset.portfolio_a.amount,
      portfolio_a_items: preset.portfolio_a.items,
      portfolio_b_name: preset.portfolio_b.name,
      portfolio_b_amount: preset.portfolio_b.amount,
      portfolio_b_items: preset.portfolio_b.items
    }).then(setComparisonResult).catch((err) => setErrorMsg(err.message));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-navy-900 to-slate-900 border border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase font-bold tracking-wider text-purple-400 font-mono">What-If Analysis</span>
            <DataSourceBadge
              dataSource={
                comparisonResult?.portfolio_a?.has_synthetic_data || comparisonResult?.portfolio_b?.has_synthetic_data
                  ? 'synthetic'
                  : 'real'
              }
            />
          </div>
          <h2 className="text-xl font-bold text-slate-100 mt-1">Multi-Asset Scenario Comparison</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Compare hypothetical allocations across all 6 asset classes to evaluate CAGR, volatility, drawdown, and Sharpe efficiency.
          </p>
        </div>

        <button
          onClick={runComparison}
          disabled={loading}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-semibold text-xs transition-colors shadow-lg shadow-purple-600/20 shrink-0"
        >
          <GitCompare className="w-4 h-4" />
          <span>{loading ? 'Comparing...' : 'Run Comparison'}</span>
        </button>
      </div>

      {/* Presets */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <span className="text-xs font-medium text-slate-400 shrink-0">Presets:</span>
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <button
              key={p.id}
              onClick={() => applyPreset(p)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                selectedPresetId === p.id
                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                  : 'bg-navy-900 text-slate-400 border border-slate-800 hover:text-slate-200'
              }`}
            >
              {p.title}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Side-by-Side Editors */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <ScenarioPortfolioEditor
          title={portfolioAName}
          setTitle={setPortfolioAName}
          amount={portfolioAAmount}
          setAmount={setPortfolioAAmount}
          items={portfolioAItems}
          setItems={setPortfolioAItems}
          allAssets={allAssets}
          accentColor="emerald"
        />
        <ScenarioPortfolioEditor
          title={portfolioBName}
          setTitle={setPortfolioBName}
          amount={portfolioBAmount}
          setAmount={setPortfolioBAmount}
          items={portfolioBItems}
          setItems={setPortfolioBItems}
          allAssets={allAssets}
          accentColor="purple"
        />
      </div>

      {comparisonResult && (
        <div className="space-y-6">
          {/* End Value & P&L Comparison Banner */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="glass-card rounded-2xl p-4 border border-emerald-500/30 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-mono text-emerald-400 uppercase block">{portfolioAName}</span>
                <span className="text-xl font-bold font-mono text-slate-100">
                  {formatMoney(comparisonResult.portfolio_a.metrics.total_value, 'INR')}
                </span>
              </div>
              <div className="text-right font-mono">
                <span className="text-[10px] text-slate-500 block">Simulated P&amp;L</span>
                <span className={`text-sm font-bold ${comparisonResult.portfolio_a.metrics.total_pnl_amount >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {comparisonResult.portfolio_a.metrics.total_pnl_amount >= 0 ? '+' : ''}
                  {formatMoney(comparisonResult.portfolio_a.metrics.total_pnl_amount, 'INR')}
                  {' '}({comparisonResult.portfolio_a.metrics.total_pnl_pct}%)
                </span>
              </div>
            </div>

            <div className="glass-card rounded-2xl p-4 border border-purple-500/30 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-mono text-purple-400 uppercase block">{portfolioBName}</span>
                <span className="text-xl font-bold font-mono text-slate-100">
                  {formatMoney(comparisonResult.portfolio_b.metrics.total_value, 'INR')}
                </span>
              </div>
              <div className="text-right font-mono">
                <span className="text-[10px] text-slate-500 block">Simulated P&amp;L</span>
                <span className={`text-sm font-bold ${comparisonResult.portfolio_b.metrics.total_pnl_amount >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {comparisonResult.portfolio_b.metrics.total_pnl_amount >= 0 ? '+' : ''}
                  {formatMoney(comparisonResult.portfolio_b.metrics.total_pnl_amount, 'INR')}
                  {' '}({comparisonResult.portfolio_b.metrics.total_pnl_pct}%)
                </span>
              </div>
            </div>
          </div>

          {/* Performance Overlay Chart */}
          <div className="glass-card rounded-2xl p-5 border border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-200">Historical Performance Overlay (Synthetic 1Y)</h3>
                <p className="text-xs text-slate-400">Cross-asset backtest curves in INR</p>
              </div>

              <div className="flex items-center gap-4 text-xs">
                <span className="flex items-center gap-1.5 text-emerald-400">
                  <span className="w-3 h-1 bg-emerald-400 rounded-full" />
                  {portfolioAName}
                </span>
                <span className="flex items-center gap-1.5 text-purple-400">
                  <span className="w-3 h-1 bg-purple-400 rounded-full" />
                  {portfolioBName}
                </span>
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%" debounce={120}>
                <LineChart data={comparisonResult.performance_overlay || []}>
                  <XAxis dataKey="date" stroke="#475569" fontSize={11} tickLine={false} />
                  <YAxis stroke="#475569" fontSize={11} tickLine={false} domain={['auto', 'auto']} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px' }}
                    formatter={(val, name) => [`₹${Number(val).toLocaleString()}`, name === 'portfolio_a' ? portfolioAName : portfolioBName]}
                  />
                  <Line type="monotone" dataKey="portfolio_a" stroke="#10b981" strokeWidth={2.5} dot={false} />
                  <Line type="monotone" dataKey="portfolio_b" stroke="#a855f7" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Metric Comparison Table */}
          <div className="glass-card rounded-2xl p-5 border border-slate-800">
            <h3 className="text-sm font-semibold text-slate-200 mb-3">Head-to-Head Quantitative Metrics</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-mono">
                    <th className="py-2.5 px-3">Metric</th>
                    <th className="py-2.5 px-3 text-emerald-400">{portfolioAName}</th>
                    <th className="py-2.5 px-3 text-purple-400">{portfolioBName}</th>
                    <th className="py-2.5 px-3">Difference (Δ)</th>
                    <th className="py-2.5 px-3">Analytical Interpretation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {comparisonResult.metric_comparisons.map((m) => (
                    <tr key={m.metric} className="hover:bg-slate-900/50">
                      <td className="py-3 px-3 font-semibold text-slate-200">{m.label}</td>
                      <td className="py-3 px-3 text-emerald-400 font-bold">{m.portfolio_a_value}</td>
                      <td className="py-3 px-3 text-purple-400 font-bold">{m.portfolio_b_value}</td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] ${m.difference >= 0 ? 'bg-purple-950 text-purple-300' : 'bg-emerald-950 text-emerald-300'}`}>
                          {m.difference >= 0 ? '+' : ''}{m.difference}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-400 font-sans text-xs">{m.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* AI Synthesis */}
          <div className="glass-card rounded-2xl p-5 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#7C3AED]" />
                <h3 className="text-sm font-semibold text-slate-200">AI Scenario Synthesis &amp; Educational Takeaways</h3>
              </div>
              <button
                onClick={() => onAskAI(`Compare these two scenarios: ${portfolioAName} vs ${portfolioBName}. What are the risk trade-offs?`, { scenario: comparisonResult })}
                className="text-xs text-violet-400 hover:text-violet-300 font-medium flex items-center gap-1"
              >
                <span>Ask AI Follow-up</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div
              className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300 leading-relaxed"
              dangerouslySetInnerHTML={{ __html: comparisonResult.comparative_analysis.replace(/\*\*(.*?)\*\*/g, '<strong class="text-slate-100">$1</strong>') }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {comparisonResult.educational_takeaways.map((takeaway, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-300 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{takeaway}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
