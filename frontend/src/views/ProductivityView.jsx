import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertTriangle,
  BarChart3,
  Award,
  ArrowRight
} from 'lucide-react';
import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell
} from 'recharts';
import { api } from '../services/api';

function formatHours(h) {
  const num = Number(h || 0);
  return `${Number.isInteger(num) ? num : Number(num.toFixed(2))} h`;
}

function formatNum(v) {
  const num = Number(v || 0);
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
}

export default function ProductivityView({
  currentPortfolio,
  onNavigatePath,
  onAskAI
}) {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await api.getTimeROI();
        if (active) setDashboard(res);
      } catch (err) {
        if (active) setErrorMsg(err.message || 'Could not load Productivity analytics.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const activities = dashboard?.activities || [];
  const summary = dashboard?.summary || {
    total_hours: 0,
    productive_hours: 0,
    non_productive_hours: 0,
    time_roi_pct: 0,
    total_output: 0,
    overall_output_per_hour: 0
  };
  const topProductive = dashboard?.top_productive_activities || [];
  const lowOutput = dashboard?.low_output_activities || [];
  const weeklyTrend = dashboard?.weekly_trend || [];
  const aiInsight = dashboard?.ai_insight || '';

  const prodSplitData = [
    { name: 'Productive Time', hours: summary.productive_hours, fill: '#10B981' },
    { name: 'Non-Productive Time', hours: summary.non_productive_hours, fill: '#64748B' }
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-[#0B1914] to-[#10241D] border border-emerald-900/50">
        <div>
          <span className="text-xs uppercase font-bold tracking-wider text-[#10B981] font-mono">
            Weekly Output &amp; Efficiency
          </span>
          <h2 className="text-xl font-bold text-slate-100 mt-1">Productivity Dashboard</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Synced directly with your SQLite Time ROI activities — track hours per activity, task completion, weekly trends, and high/low-output breakdown.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            onClick={() => onNavigatePath('/time-roi')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#07110D] hover:bg-emerald-950 text-slate-200 border border-emerald-900/60 text-xs font-medium transition-colors"
          >
            <Clock className="w-3.5 h-3.5 text-[#10B981]" />
            <span>Manage Activities</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() =>
              onAskAI(
                `Review my productivity metrics: ${summary.productive_hours}h productive out of ${summary.total_hours}h (${summary.time_roi_pct}% Time ROI), total ${summary.total_output} outputs. ${aiInsight}`,
                { portfolio: currentPortfolio }
              )
            }
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 text-violet-300 border border-[#7C3AED]/40 text-xs font-semibold transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            <span>AI Productivity Coach</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Royal Purple Computed AI Insight Card */}
      <div
        data-testid="productivity-ai-insight-card"
        className="p-5 rounded-2xl bg-[#7C3AED]/15 border border-[#7C3AED]/50 shadow-lg shadow-[#7C3AED]/10 flex items-start gap-3.5"
      >
        <div className="w-9 h-9 rounded-xl bg-[#7C3AED] text-white flex items-center justify-center shrink-0 shadow-md shadow-[#7C3AED]/30">
          <Sparkles className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-violet-300 font-mono">
              AI Weekly Productivity Insight
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#7C3AED]/30 text-violet-200 border border-[#7C3AED]/40">
              Computed Live
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
            {loading ? 'Analyzing tracked activity ratios...' : aiInsight}
          </p>
        </div>
      </div>

      {/* Top Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-mono">
        <div className="glass-card p-4 rounded-2xl border border-emerald-900/50">
          <span className="text-[10px] text-slate-400 uppercase block">Total Hours</span>
          <span className="text-xl font-bold text-slate-100 mt-1 block">{formatHours(summary.total_hours)}</span>
          <span className="text-[11px] text-slate-400 mt-0.5 block">{activities.length} activities</span>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-[#10B981]/35">
          <span className="text-[10px] text-slate-400 uppercase block">Productive vs Non-Prod</span>
          <span className="text-xl font-bold text-[#10B981] mt-1 block">
            {formatHours(summary.productive_hours)} / {formatHours(summary.non_productive_hours)}
          </span>
          <span className="text-[11px] text-slate-400 mt-0.5 block">Time ROI: {summary.time_roi_pct}%</span>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-emerald-900/50">
          <span className="text-[10px] text-slate-400 uppercase block">Task Completion</span>
          <span className="text-xl font-bold text-emerald-300 mt-1 block">
            {formatNum(summary.total_output)} outputs
          </span>
          <span className="text-[11px] text-slate-400 mt-0.5 block">Across productive sessions</span>
        </div>

        <div className="glass-card p-4 rounded-2xl border border-[#7C3AED]/35">
          <span className="text-[10px] text-slate-400 uppercase block">Avg Output Efficiency</span>
          <span className="text-xl font-bold text-violet-300 mt-1 block">
            {summary.overall_output_per_hour} / hr
          </span>
          <span className="text-[11px] text-slate-400 mt-0.5 block">Top: {topProductive[0]?.name || '—'}</span>
        </div>
      </div>

      {/* Charts Row 1: Weekly Productivity Chart + Weekly Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-3" data-testid="weekly-productivity-chart">
          <div className="flex items-center justify-between border-b border-emerald-950 pb-2.5">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#10B981]" />
              <h3 className="text-sm font-bold text-slate-100">Weekly Productivity Chart (Mon–Sun)</h3>
            </div>
            <span className="text-[11px] font-mono text-slate-400">Hours / Day</span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%" debounce={120}>
              <BarChart data={weeklyTrend}>
                <XAxis dataKey="day" stroke="#64748b" fontSize={11} tickLine={false} />
                <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0B1914', borderColor: '#1B3B2F', borderRadius: '10px' }}
                />
                <Bar dataKey="productive_hours" name="Productive (h)" stackId="a" fill="#10B981" radius={[0, 0, 0, 0]} />
                <Bar dataKey="non_productive_hours" name="Non-Productive (h)" stackId="a" fill="#475569" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-3" data-testid="weekly-trend-chart">
          <div className="flex items-center justify-between border-b border-emerald-950 pb-2.5">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#10B981]" />
              <h3 className="text-sm font-bold text-slate-100">Weekly Time ROI Trend (%)</h3>
            </div>
            <span className="text-[11px] font-mono text-[#10B981]">Target ≥ 65%</span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%" debounce={120}>
              <AreaChart data={weeklyTrend}>
                <defs>
                  <linearGradient id="weeklyRoiGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="day" stroke="#64748b" fontSize={11} tickLine={false} />
                <YAxis stroke="#64748b" fontSize={11} tickLine={false} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0B1914', borderColor: '#1B3B2F', borderRadius: '10px' }}
                  formatter={(val, name) => [name === 'Time ROI %' ? `${val}%` : val, name]}
                />
                <Area type="monotone" dataKey="time_roi_pct" name="Time ROI %" stroke="#10B981" strokeWidth={2.5} fill="url(#weeklyRoiGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Hours per Activity + Productive vs Non-Productive + Task Completion */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-3">
          <div className="flex items-center justify-between border-b border-emerald-950 pb-2.5">
            <h3 className="text-sm font-bold text-slate-100">Hours per Activity &amp; Task Completion</h3>
            <span className="text-[11px] font-mono text-slate-400">Output Achieved</span>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%" debounce={120}>
              <BarChart data={activities}>
                <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} />
                <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0B1914', borderColor: '#1B3B2F', borderRadius: '10px' }}
                />
                <Bar dataKey="hours" name="Hours Invested" radius={[6, 6, 0, 0]}>
                  {activities.map((act) => (
                    <Cell key={act.id} fill={act.color || '#10B981'} />
                  ))}
                </Bar>
                <Bar dataKey="output_count" name="Measurable Output" fill="#7C3AED" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-4">
          <div className="flex items-center justify-between border-b border-emerald-950 pb-2.5">
            <h3 className="text-sm font-bold text-slate-100">Productive vs Non-Productive Time</h3>
            <span className="text-xs font-mono text-[#10B981]">{summary.time_roi_pct}% Productive</span>
          </div>

          <div className="h-36 w-full">
            <ResponsiveContainer width="100%" height="100%" debounce={120}>
              <BarChart data={prodSplitData} layout="vertical">
                <XAxis type="number" stroke="#64748b" fontSize={11} tickLine={false} />
                <YAxis type="category" dataKey="name" stroke="#94a3b8" fontSize={11} width={135} tickLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0B1914', borderColor: '#1B3B2F', borderRadius: '10px' }}
                  formatter={(v) => [`${v}h`, 'Hours']}
                />
                <Bar dataKey="hours" radius={[0, 6, 6, 0]}>
                  {prodSplitData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-2 pt-2 border-t border-emerald-950">
            <span className="text-[11px] font-semibold uppercase text-slate-400 block">
              Task / Topic Completion Share
            </span>
            {activities
              .filter((a) => a.output_count > 0)
              .map((act) => {
                const pct = summary.total_output > 0 ? Math.round((act.output_count / summary.total_output) * 100) : 0;
                return (
                  <div key={act.id} className="space-y-1">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="text-slate-200">{act.name}</span>
                      <span className="text-[#10B981]">
                        {formatNum(act.output_count)} {act.output_unit} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-[#07110D] rounded-full overflow-hidden">
                      <div className="h-full bg-[#10B981] rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      </div>

      {/* Top Productive vs Low-Output Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-3">
          <div className="flex items-center gap-2 border-b border-emerald-950 pb-2.5">
            <Award className="w-4 h-4 text-[#10B981]" />
            <h3 className="text-sm font-bold text-slate-100">Top Productive Activities</h3>
          </div>

          <div className="space-y-2.5">
            {topProductive.length === 0 ? (
              <p className="text-xs text-slate-400">No productive activities with output &gt; 0 yet.</p>
            ) : (
              topProductive.map((act, idx) => (
                <div
                  key={act.id}
                  className="p-3 rounded-xl bg-[#07110D]/80 border border-emerald-950 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-lg bg-[#10B981]/15 text-[#10B981] font-mono text-xs font-bold flex items-center justify-center">
                      #{idx + 1}
                    </span>
                    <div>
                      <span className="text-xs font-semibold text-slate-100 block">{act.name}</span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        {formatNum(act.hours)}h invested • {formatNum(act.output_count)} {act.output_unit}
                      </span>
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <span className="text-xs font-bold text-[#10B981] block">
                      {act.output_per_hour} {act.output_unit}/hr
                    </span>
                    <span className="text-[10px] text-slate-400">{act.time_share_pct}% of time</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-3">
          <div className="flex items-center gap-2 border-b border-emerald-950 pb-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-slate-100">Low-Output Activities</h3>
          </div>

          <div className="space-y-2.5">
            {lowOutput.length === 0 ? (
              <div className="p-3 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 text-xs text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>All activities are meeting or exceeding average output efficiency.</span>
              </div>
            ) : (
              lowOutput.map((act) => (
                <div
                  key={act.id}
                  className="p-3 rounded-xl bg-[#07110D]/80 border border-emerald-950 flex items-center justify-between gap-3"
                >
                  <div>
                    <span className="text-xs font-semibold text-slate-100 block">{act.name}</span>
                    <span className="text-[11px] text-slate-400 font-mono">
                      {formatNum(act.hours)}h ({act.time_share_pct}% share) • {formatNum(act.output_count)} {act.output_unit}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-mono font-bold px-2.5 py-1 rounded-lg border ${
                      act.output_count <= 0
                        ? 'bg-slate-800 text-slate-300 border-slate-700'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {act.output_per_hour} {act.output_unit}/hr
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
