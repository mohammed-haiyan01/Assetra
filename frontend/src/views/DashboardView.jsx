import React from 'react';
import {
  Wallet,
  TrendingUp,
  ShieldAlert,
  Percent,
  Sliders,
  Sparkles,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight
} from 'lucide-react';
import {
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import MetricCard from '../components/MetricCard';
import RiskBadge from '../components/RiskBadge';
import { CATEGORY_COLORS, formatMoney, formatNativeAssetPrice, currencySymbol } from '../utils/formatters';

export default function DashboardView({
  portfolio,
  marketOverview,
  savedSimulations,
  onNavigate,
  onSelectPortfolio,
  onAskAI
}) {
  const baseCcy = portfolio?.currency || 'INR';
  const ccySym = currencySymbol(baseCcy);

  const metrics = portfolio?.metrics || {
    expected_cagr: 0,
    annualized_volatility: 0,
    sharpe_ratio: 0,
    max_drawdown: 0,
    var_95: 0,
    diversification_score: 0,
    risk_category: 'Balanced (Moderate Risk)',
    total_value: 100000.0,
    total_pnl_amount: 0,
    total_pnl_pct: 0
  };

  const initialAmt = portfolio?.initial_amount || 100000;
  const totalVal = metrics.total_value || initialAmt;
  const totalPnlAmt = metrics.total_pnl_amount ?? (totalVal - initialAmt);
  const totalGainPct = metrics.total_pnl_pct ?? (((totalVal - initialAmt) / initialAmt) * 100);

  const categoryData = Object.entries(portfolio?.category_breakdown || {})
    .map(([name, value]) => ({ name, value: Math.round(value * 10) / 10 }));

  const backtestData = portfolio?.backtest_series || [];
  const allocations = portfolio?.allocations || [];

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-emerald-950/40 via-navy-900 to-cyan-950/40 border border-emerald-500/20">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase font-bold tracking-wider text-emerald-400 font-mono">
              Unified Multi-Asset Portfolio
            </span>
            <RiskBadge level={metrics.risk_category} />
            <span className="text-[10px] font-mono bg-amber-500/10 text-amber-300 border border-amber-500/25 px-2 py-0.5 rounded-full">
              Synthetic Demo Data
            </span>
          </div>
          <h2 className="text-xl font-bold text-slate-100 mt-1">
            {portfolio?.name || 'Global 6-Asset Balanced Portfolio'}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 max-w-2xl">
            Simulated portfolio across {categoryData.length} asset classes computed in Python/NumPy with FX normalization and native asset calendars.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => onNavigate('simulator')}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors shadow-lg shadow-emerald-500/20"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Open Simulator</span>
          </button>
          <button
            onClick={() => onAskAI(`Explain why my multi-asset portfolio is evaluated with ${metrics.annualized_volatility}% volatility and ${metrics.diversification_score}/100 diversification.`, { portfolio })}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            <span>Explain with AI</span>
          </button>
        </div>
      </div>

      {/* Primary Metric Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <MetricCard
          title="Simulated Portfolio Value"
          value={formatMoney(totalVal, baseCcy)}
          subtext={`Invested: ${formatMoney(initialAmt, baseCcy, 0)} | P&L: ${totalPnlAmt >= 0 ? '+' : ''}${formatMoney(totalPnlAmt, baseCcy)}`}
          icon={Wallet}
          badge={`${totalGainPct >= 0 ? '+' : ''}${totalGainPct.toFixed(2)}%`}
          badgeColor={totalGainPct >= 0 ? 'emerald' : 'rose'}
        />
        <MetricCard
          title="Historical CAGR"
          value={`${metrics.expected_cagr}%`}
          subtext="Annualized Compound Return"
          icon={TrendingUp}
          badge="Backtest Return"
          badgeColor="cyan"
        />
        <MetricCard
          title="Annualized Volatility"
          value={`${metrics.annualized_volatility}%`}
          subtext="Annual Standard Deviation"
          icon={Percent}
          badge={metrics.risk_category}
          badgeColor="amber"
        />
        <MetricCard
          title="Diversification Score"
          value={`${metrics.diversification_score} / 100`}
          subtext={`HHI Index: ${metrics.herfindahl_index ?? '0.18'}`}
          icon={ShieldAlert}
          badge={metrics.diversification_score >= 70 ? 'Well Spread' : 'Concentrated'}
          badgeColor={metrics.diversification_score >= 70 ? 'emerald' : 'amber'}
        />
      </div>

      {/* Secondary Metrics Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="glass-card p-3.5 rounded-xl border border-slate-800">
          <span className="text-[11px] text-slate-400 uppercase tracking-wider block">Sharpe Ratio</span>
          <span className="text-lg font-bold font-mono text-slate-100">{metrics.sharpe_ratio}</span>
          <span className="text-[10px] text-slate-500 block mt-0.5">Risk-adjusted return efficiency</span>
        </div>
        <div className="glass-card p-3.5 rounded-xl border border-slate-800">
          <span className="text-[11px] text-slate-400 uppercase tracking-wider block">Max Drawdown</span>
          <span className="text-lg font-bold font-mono text-rose-400">{metrics.max_drawdown}%</span>
          <span className="text-[10px] text-slate-500 block mt-0.5">Peak-to-trough historical dip</span>
        </div>
        <div className="glass-card p-3.5 rounded-xl border border-slate-800">
          <span className="text-[11px] text-slate-400 uppercase tracking-wider block">1-Day VaR (95%)</span>
          <span className="text-lg font-bold font-mono text-amber-400">{metrics.var_95}%</span>
          <span className="text-[10px] text-slate-500 block mt-0.5">95% statistical daily loss limit</span>
        </div>
        <div className="glass-card p-3.5 rounded-xl border border-slate-800">
          <span className="text-[11px] text-slate-400 uppercase tracking-wider block">Multi-Asset Breadth</span>
          <span className="text-lg font-bold font-mono text-slate-100">{allocations.length} Positions</span>
          <span className="text-[10px] text-slate-500 block mt-0.5">Across {categoryData.length} asset classes</span>
        </div>
      </div>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-card rounded-2xl p-5 border border-slate-800 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-200">Simulated Multi-Asset Performance</h3>
              <p className="text-xs text-slate-400">Buy-and-hold portfolio backtest vs Equal-Weighted Benchmark ({baseCcy})</p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1.5 text-emerald-400">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                Portfolio ({formatMoney(totalVal, baseCcy)})
              </span>
              <span className="flex items-center gap-1.5 text-slate-400">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-600" />
                Benchmark
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            {backtestData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={backtestData}>
                  <defs>
                    <linearGradient id="colorPort" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="date" stroke="#475569" fontSize={11} tickLine={false} />
                  <YAxis stroke="#475569" fontSize={11} tickLine={false} domain={['auto', 'auto']} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px' }}
                    labelStyle={{ color: '#94a3b8', fontSize: '11px' }}
                    formatter={(val) => [`${ccySym}${Number(val).toLocaleString()}`, '']}
                  />
                  <Area type="monotone" dataKey="portfolio_value" stroke="#10b981" strokeWidth={2} fillOpacity={1} fill="url(#colorPort)" />
                  <Area type="monotone" dataKey="benchmark_value" stroke="#64748b" strokeWidth={1.5} strokeDasharray="3 3" fillOpacity={0} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Loading backtest chart...
              </div>
            )}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500">
            <span>Synthetic aligned 1-year simulation</span>
            <span>Past simulated results do not guarantee future returns</span>
          </div>
        </div>

        {/* Asset Class Allocation Donut */}
        <div className="glass-card rounded-2xl p-5 border border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-200">Asset Class Allocation</h3>
              <p className="text-xs text-slate-400">Capital spread across classes</p>
            </div>
            <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950/70 px-2 py-0.5 rounded border border-emerald-800/60">
              100% Allocated
            </span>
          </div>

          <div className="h-48 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={76}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {categoryData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={CATEGORY_COLORS[entry.name] || '#8b5cf6'} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px' }}
                  formatter={(val) => [`${val}%`, 'Allocation']}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-1.5 mt-2">
            {categoryData.map((cat) => (
              <div key={cat.name} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: CATEGORY_COLORS[cat.name] || '#8b5cf6' }}
                  />
                  <span className="text-slate-300 truncate">{cat.name}</span>
                </div>
                <span className="font-mono font-medium text-slate-200">{cat.value}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Multi-Asset Holdings Breakdown Table */}
      {allocations.length > 0 && (
        <div className="glass-card rounded-2xl p-5 border border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-200">Multi-Asset Holdings & P&amp;L Breakdown</h3>
              <p className="text-xs text-slate-400">Asset-specific units, native quotes, and simulated historical profit &amp; loss</p>
            </div>
            <button
              onClick={() => onNavigate('simulator')}
              className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
            >
              <span>Modify Holdings</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px]">
                  <th className="py-2.5 px-3">Asset</th>
                  <th className="py-2.5 px-3">Class</th>
                  <th className="py-2.5 px-3 text-right">Weight</th>
                  <th className="py-2.5 px-3 text-right">Spot Quote</th>
                  <th className="py-2.5 px-3 text-right">Quantity / Units</th>
                  <th className="py-2.5 px-3 text-right">Invested</th>
                  <th className="py-2.5 px-3 text-right">Sim. Value</th>
                  <th className="py-2.5 px-3 text-right">Sim. P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {allocations.map((al) => {
                  const isPos = (al.profit_loss_amount || 0) >= 0;
                  return (
                    <tr key={al.symbol} className="hover:bg-slate-900/50">
                      <td className="py-2.5 px-3">
                        <span className="font-bold text-slate-100 block">{al.symbol}</span>
                        <span className="text-[10px] text-slate-400 font-sans">{al.name}</span>
                      </td>
                      <td className="py-2.5 px-3 font-sans">
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/70">
                          {al.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-200">{al.weight_pct}%</td>
                      <td className="py-2.5 px-3 text-right text-slate-300">
                        {formatNativeAssetPrice(al.native_price, al.native_currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-cyan-300">
                        {Number(al.units).toFixed(4)} <span className="text-[10px] text-slate-500">{al.unit_label}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-300">
                        {formatMoney(al.allocated_amount, baseCcy)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-100 font-semibold">
                        {formatMoney(al.simulated_current_value, baseCcy)}
                      </td>
                      <td className={`py-2.5 px-3 text-right font-semibold ${isPos ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {isPos ? '+' : ''}{formatMoney(al.profit_loss_amount, baseCcy)} ({isPos ? '+' : ''}{al.profit_loss_pct}%)
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Market Overview & Saved Simulations Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Market Overview across ALL 6 Asset Classes */}
        <div className="glass-card rounded-2xl p-5 border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-200">6-Class Market Overview (Synthetic)</h3>
              <p className="text-xs text-slate-400">Top daily movers &amp; average category risk metrics</p>
            </div>
            <button
              onClick={() => onNavigate('assets')}
              className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
            >
              <span>Explore All 18</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <span className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider block">Top Movers</span>
              {(marketOverview?.top_gainers || []).slice(0, 4).map((g) => (
                <div key={g.symbol} className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800/80 flex items-center justify-between">
                  <div className="min-w-0">
                    <span className="font-bold text-xs text-slate-200 font-mono">{g.symbol}</span>
                    <span className="text-[10px] text-slate-400 block truncate max-w-[130px]">{g.category}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-mono font-medium text-slate-300">
                      {formatNativeAssetPrice(g.current_price, g.currency)}
                    </span>
                    <span className={`flex items-center justify-end text-[11px] font-mono ${g.change_24h_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {g.change_24h_pct >= 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                      {g.change_24h_pct >= 0 ? '+' : ''}{g.change_24h_pct}%
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <span className="text-[11px] font-semibold text-cyan-400 uppercase tracking-wider block">All 6 Asset Classes</span>
              {(marketOverview?.category_summary || []).map((c) => (
                <div key={c.category} className="p-2 rounded-xl bg-slate-900/80 border border-slate-800/80 flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-xs text-slate-200">{c.category}</span>
                    <span className="text-[10px] text-slate-400 block">{c.asset_count} assets</span>
                  </div>
                  <div className="text-right font-mono">
                    <span className="text-[11px] text-emerald-400">CAGR {c.avg_cagr >= 0 ? '+' : ''}{c.avg_cagr}%</span>
                    <span className="text-[10px] text-amber-400 block">Vol {c.avg_volatility}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Saved Simulations */}
        <div className="glass-card rounded-2xl p-5 border border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-200">Saved Multi-Asset Portfolios</h3>
              <p className="text-xs text-slate-400">Click any saved portfolio to load it into Dashboard &amp; Simulator</p>
            </div>
            <button
              onClick={() => onNavigate('scenarios')}
              className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
            >
              <span>Compare Scenarios</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2.5 my-2">
            {(savedSimulations || []).slice(0, 4).map((sim) => {
              const isSelected = portfolio?.id === sim.id;
              return (
                <div
                  key={sim.id}
                  className={`p-3 rounded-xl border transition-colors flex items-center justify-between cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-950/30 border-emerald-500/40'
                      : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                  }`}
                  onClick={() => {
                    if (onSelectPortfolio) onSelectPortfolio(sim);
                  }}
                >
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-200 truncate">{sim.name}</span>
                      <RiskBadge level={sim.metrics?.risk_category} />
                    </div>
                    <span className="text-[11px] text-slate-400 block mt-0.5">
                      {formatMoney(sim.initial_amount, sim.currency, 0)} • {sim.allocations?.length || 0} Assets • Sharpe: {sim.metrics?.sharpe_ratio}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-mono font-semibold text-emerald-400">
                      +{sim.metrics?.expected_cagr}% CAGR
                    </span>
                    <span className="text-[10px] text-slate-500 block">Vol: {sim.metrics?.annualized_volatility}%</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 p-3 rounded-xl bg-gradient-to-r from-sky-950/40 to-indigo-950/40 border border-sky-800/40 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="text-xs text-slate-300 font-medium">Compare portfolios across all 6 asset classes</span>
            </div>
            <button
              onClick={() => onNavigate('scenarios')}
              className="px-3 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 text-xs font-medium transition-colors shrink-0"
            >
              Launch Comparison
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
