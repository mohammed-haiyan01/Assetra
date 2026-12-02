import React, { useState, useMemo } from 'react';
import { Clock, TrendingUp, Sparkles, ShieldAlert, Calculator } from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import { formatMoney, currencySymbol } from '../utils/formatters';

export default function TimeROIView({ currentPortfolio, onAskAI }) {
  const baseCcy = currentPortfolio?.currency || 'INR';
  const ccySym = currencySymbol(baseCcy);
  const portfolioCagr = currentPortfolio?.metrics?.expected_cagr;

  const [initialCapital, setInitialCapital] = useState(currentPortfolio?.initial_amount || 100000);
  const [monthlySip, setMonthlySip] = useState(5000);
  const [annualReturnPct, setAnnualReturnPct] = useState(
    portfolioCagr && portfolioCagr > 0 && portfolioCagr < 40 ? Number(portfolioCagr.toFixed(1)) : 12.0
  );
  const [inflationPct, setInflationPct] = useState(6.0);
  const [yearsHorizon, setYearsHorizon] = useState(10);

  const projection = useMemo(() => {
    const rMonthly = annualReturnPct / 100.0 / 12.0;
    const infAnnual = inflationPct / 100.0;
    const rows = [];

    let nominalVal = initialCapital;
    let totalInvested = initialCapital;

    rows.push({
      year: 'Year 0',
      invested: Math.round(totalInvested),
      projectedValue: Math.round(nominalVal),
      realValue: Math.round(nominalVal)
    });

    for (let yr = 1; yr <= yearsHorizon; yr++) {
      for (let m = 0; m < 12; m++) {
        nominalVal = nominalVal * (1 + rMonthly) + monthlySip;
        totalInvested += monthlySip;
      }
      const realVal = nominalVal / Math.pow(1 + infAnnual, yr);
      rows.push({
        year: `Year ${yr}`,
        invested: Math.round(totalInvested),
        projectedValue: Math.round(nominalVal),
        realValue: Math.round(realVal)
      });
    }
    return rows;
  }, [initialCapital, monthlySip, annualReturnPct, inflationPct, yearsHorizon]);

  const finalRow = projection[projection.length - 1] || { invested: 0, projectedValue: 0, realValue: 0 };
  const totalGain = finalRow.projectedValue - finalRow.invested;
  const roiMultiple = finalRow.invested > 0 ? finalRow.projectedValue / finalRow.invested : 1;
  const ruleOf72Years = annualReturnPct > 0 ? (72.0 / annualReturnPct).toFixed(1) : '∞';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-[#0B1914] to-[#10241D] border border-emerald-900/50">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase font-bold tracking-wider text-[#10B981] font-mono">
              Compounding Horizon
            </span>
            <span className="text-[10px] font-mono bg-amber-500/10 text-amber-300 border border-amber-500/25 px-2 py-0.5 rounded-full">
              Hypothetical Projection Only
            </span>
          </div>
          <h2 className="text-xl font-bold text-slate-100 mt-1">Time ROI &amp; Compounding Simulator</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Explore how time horizon, monthly SIP contributions, and inflation shape long-term virtual wealth.
          </p>
        </div>

        <button
          onClick={() =>
            onAskAI(
              `Explain the Time ROI trade-off over ${yearsHorizon} years at ${annualReturnPct}% hypothetical annual return with ${inflationPct}% inflation.`,
              { portfolio: currentPortfolio }
            )
          }
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 text-violet-300 border border-[#7C3AED]/40 text-xs font-semibold transition-colors shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5 text-violet-400" />
          <span>Ask AI About Compounding</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Controls (4 cols) */}
        <div className="lg:col-span-4 glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-4">
          <div className="flex items-center gap-2 border-b border-emerald-950 pb-2.5">
            <Calculator className="w-4 h-4 text-[#10B981]" />
            <h3 className="text-sm font-bold text-slate-100">Horizon Parameters</h3>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="text-slate-400 block mb-1">Initial Virtual Investment ({ccySym})</label>
              <input
                type="number"
                min="0"
                step="5000"
                value={initialCapital}
                onChange={(e) => setInitialCapital(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-[#07110D] border border-emerald-900/60 rounded-xl px-3 py-2 font-mono text-slate-100 focus:outline-none focus:border-[#10B981]"
              />
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Monthly SIP Contribution ({ccySym})</label>
              <input
                type="number"
                min="0"
                step="1000"
                value={monthlySip}
                onChange={(e) => setMonthlySip(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-[#07110D] border border-emerald-900/60 rounded-xl px-3 py-2 font-mono text-slate-100 focus:outline-none focus:border-[#10B981]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label className="text-slate-400">Hypothetical Annual Return (%)</label>
                <span className="font-mono font-bold text-[#10B981]">{annualReturnPct}%</span>
              </div>
              <input
                type="range"
                min="1"
                max="30"
                step="0.5"
                value={annualReturnPct}
                onChange={(e) => setAnnualReturnPct(Number(e.target.value))}
                className="w-full accent-[#10B981]"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label className="text-slate-400">Assumed Inflation (% p.a.)</label>
                <span className="font-mono font-bold text-amber-400">{inflationPct}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="12"
                step="0.5"
                value={inflationPct}
                onChange={(e) => setInflationPct(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label className="text-slate-400">Time Horizon (Years)</label>
                <span className="font-mono font-bold text-slate-100">{yearsHorizon} Years</span>
              </div>
              <div className="flex gap-1.5 mt-1">
                {[3, 5, 10, 15, 20].map((yr) => (
                  <button
                    key={yr}
                    onClick={() => setYearsHorizon(yr)}
                    className={`flex-1 py-1.5 rounded-lg font-mono text-xs transition-colors ${
                      yearsHorizon === yr
                        ? 'bg-[#10B981] text-[#07110D] font-bold'
                        : 'bg-[#07110D] text-slate-400 border border-emerald-900/50 hover:text-slate-200'
                    }`}
                  >
                    {yr}Y
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>Educational math illustration only. Markets fluctuate and returns are never guaranteed.</span>
          </div>
        </div>

        {/* Metrics & Chart (8 cols) */}
        <div className="lg:col-span-8 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
            <div className="glass-card p-4 rounded-2xl border border-emerald-900/50">
              <span className="text-[10px] text-slate-400 uppercase block">Total Invested</span>
              <span className="text-base font-bold text-slate-100 mt-1 block">
                {formatMoney(finalRow.invested, baseCcy, 0)}
              </span>
            </div>
            <div className="glass-card p-4 rounded-2xl border border-[#10B981]/30">
              <span className="text-[10px] text-slate-400 uppercase block">Projected Value</span>
              <span className="text-base font-bold text-[#10B981] mt-1 block">
                {formatMoney(finalRow.projectedValue, baseCcy, 0)}
              </span>
            </div>
            <div className="glass-card p-4 rounded-2xl border border-emerald-900/50">
              <span className="text-[10px] text-slate-400 uppercase block">Inflation-Adj Value</span>
              <span className="text-base font-bold text-emerald-300 mt-1 block">
                {formatMoney(finalRow.realValue, baseCcy, 0)}
              </span>
            </div>
            <div className="glass-card p-4 rounded-2xl border border-[#7C3AED]/35">
              <span className="text-[10px] text-slate-400 uppercase block">Rule of 72 / Multiple</span>
              <span className="text-base font-bold text-violet-300 mt-1 block">
                {ruleOf72Years}y • {roiMultiple.toFixed(2)}x
              </span>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-5 border border-emerald-900/50">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-200">Compounding Trajectory ({yearsHorizon} Years)</h3>
                <p className="text-xs text-slate-400">
                  Hypothetical gain of +{formatMoney(totalGain, baseCcy, 0)} over invested capital
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="flex items-center gap-1.5 text-[#10B981]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" /> Nominal Value
                </span>
                <span className="flex items-center gap-1.5 text-amber-300">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> Real (Inflation-Adj)
                </span>
                <span className="flex items-center gap-1.5 text-slate-400">
                  <span className="w-2.5 h-2.5 rounded-sm bg-slate-500" /> Invested
                </span>
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={projection}>
                  <defs>
                    <linearGradient id="roiGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="year" stroke="#64748b" fontSize={11} tickLine={false} />
                  <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0B1914', borderColor: '#1B3B2F', borderRadius: '10px' }}
                    formatter={(val) => [formatMoney(val, baseCcy, 0), '']}
                  />
                  <Area type="monotone" dataKey="projectedValue" stroke="#10B981" strokeWidth={2.5} fill="url(#roiGrad)" />
                  <Area type="monotone" dataKey="realValue" stroke="#f59e0b" strokeWidth={2} fillOpacity={0} />
                  <Area type="monotone" dataKey="invested" stroke="#64748b" strokeWidth={1.5} strokeDasharray="3 3" fillOpacity={0} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
