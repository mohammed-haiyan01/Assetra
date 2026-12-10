import React, { useState, useEffect, useMemo } from 'react';
import {
  Clock,
  Sparkles,
  ShieldAlert,
  Calculator,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  RotateCcw,
  PieChart as PieChartIcon,
  CheckCircle2
} from 'lucide-react';
import {
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import { HowToReadPanel, InfoTooltip, StatusChip } from '../components/HelpUI';
import { getStatusChip, METRIC_EXPLANATIONS, PAGE_GUIDES } from '../config/uiExplanations';
import { api } from '../services/api';
import { formatMoney, currencySymbol } from '../utils/formatters';

function formatHours(h) {
  const num = Number(h || 0);
  return `${Number.isInteger(num) ? num : Number(num.toFixed(2))} h`;
}

function formatNum(v) {
  const num = Number(v || 0);
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
}

export default function TimeROIView({ currentPortfolio, onAskAI }) {
  const [activeTab, setActiveTab] = useState('time-roi');

  // SQLite-backed Time ROI state
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  // Add Activity Form
  const [newName, setNewName] = useState('');
  const [newHours, setNewHours] = useState('');
  const [newOutput, setNewOutput] = useState('');
  const [newUnit, setNewUnit] = useState('tasks');

  // Inline Edit Row State
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', hours: '', output_count: '', output_unit: 'tasks' });

  const loadTimeROI = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.getTimeROI();
      setDashboard(res);
    } catch (err) {
      setErrorMsg(err.message || 'Could not load Time ROI activities.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTimeROI();
  }, []);

  const handleAddActivity = async (e) => {
    e.preventDefault();
    const hoursNum = parseFloat(newHours);
    const outputNum = newOutput === '' ? 0 : parseFloat(newOutput);
    if (!newName.trim() || Number.isNaN(hoursNum) || hoursNum <= 0) {
      setErrorMsg('Please enter an activity name and positive hours (> 0).');
      return;
    }
    if (Number.isNaN(outputNum) || outputNum < 0) {
      setErrorMsg('Output must be 0 or greater.');
      return;
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const res = await api.createTimeActivity({
        name: newName.trim(),
        hours: hoursNum,
        output_count: outputNum,
        output_unit: newUnit.trim() || (outputNum > 0 ? 'tasks' : 'output'),
        color: outputNum > 0 ? '#10B981' : '#64748B'
      });
      setDashboard(res);
      setNewName('');
      setNewHours('');
      setNewOutput('');
      setNewUnit('tasks');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to add activity.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (act) => {
    setEditingId(act.id);
    setEditForm({
      name: act.name,
      hours: String(act.hours),
      output_count: String(act.output_count),
      output_unit: act.output_unit || 'tasks'
    });
    setErrorMsg('');
  };

  const handleSaveEdit = async (id) => {
    const hoursNum = parseFloat(editForm.hours);
    const outputNum = parseFloat(editForm.output_count);
    if (!editForm.name.trim() || Number.isNaN(hoursNum) || hoursNum <= 0 || Number.isNaN(outputNum) || outputNum < 0) {
      setErrorMsg('Edited hours must be > 0 and output >= 0.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await api.updateTimeActivity(id, {
        name: editForm.name.trim(),
        hours: hoursNum,
        output_count: outputNum,
        output_unit: editForm.output_unit.trim() || 'tasks',
        color: outputNum > 0 ? '#10B981' : '#64748B'
      });
      setDashboard(res);
      setEditingId(null);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to update activity.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteActivity = async (id) => {
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await api.deleteTimeActivity(id);
      setDashboard(res);
      if (editingId === id) setEditingId(null);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to delete activity.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await api.resetTimeActivities();
      setDashboard(res);
      setEditingId(null);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to reset default activities.');
    } finally {
      setSaving(false);
    }
  };

  // Extra Tab: SIP & Compounding Calculator State (preserved from previous implementation)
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

  const activities = dashboard?.activities || [];
  const summary = dashboard?.summary || {
    total_hours: 0,
    productive_hours: 0,
    non_productive_hours: 0,
    time_roi_pct: 0,
    total_output: 0,
    overall_output_per_hour: 0,
    disclaimer: 'Time ROI is a simplified productivity metric and does not represent financial return.'
  };

  const codingExample =
    activities.find((a) => a.name.toLowerCase() === 'coding') ||
    activities.find((a) => a.output_count > 0) || {
      name: 'Coding',
      hours: 10,
      output_count: 8,
      output_unit: 'tasks',
      output_per_hour: 0.8
    };

  return (
    <div className="space-y-6">
      {/* Page Header + Tab Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-[#0B1914] to-[#10241D] border border-emerald-900/50">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase font-bold tracking-wider text-[#10B981] font-mono">
              Productivity &amp; Time Allocation
            </span>
            <span className="text-[10px] font-mono bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/30 px-2 py-0.5 rounded-full">
              SQLite Persisted
            </span>
          </div>
          <h2 className="text-xl font-bold text-slate-100 mt-1">Time ROI &amp; Output Analytics</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Measure output per invested hour across coding, learning, meetings, and leisure.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex rounded-xl bg-[#07110D] p-1 border border-emerald-900/60">
            <button
              onClick={() => setActiveTab('time-roi')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'time-roi'
                  ? 'bg-[#10B981] text-[#07110D]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Time ROI Tracker
            </button>
            <button
              onClick={() => setActiveTab('compounding')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'compounding'
                  ? 'bg-[#10B981] text-[#07110D]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              SIP / Compounding
            </button>
          </div>

          <button
            onClick={() =>
              onAskAI(
                activeTab === 'time-roi'
                  ? `Analyze my weekly Time ROI of ${summary.time_roi_pct}% (${summary.productive_hours}h productive out of ${summary.total_hours}h total). How can I raise measurable output per hour?`
                  : `Explain the compounding trade-off over ${yearsHorizon} years at ${annualReturnPct}% annual return.`,
                { portfolio: currentPortfolio }
              )
            }
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 text-violet-300 border border-[#7C3AED]/40 text-xs font-semibold transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            <span>Ask AI</span>
          </button>
        </div>
      </div>

      {activeTab === 'time-roi' ? (
        <div className="space-y-6">
          {/* Disclaimer Banner */}
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2.5 text-xs text-amber-200">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
            <span data-testid="time-roi-disclaimer" className="font-medium">
              {summary.disclaimer}
            </span>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          <HowToReadPanel guide={PAGE_GUIDES.timeRoi} />

          {/* Top KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono">
            <div className="glass-card p-5 rounded-2xl border border-emerald-900/50">
              <span className="text-[11px] text-slate-300 uppercase flex items-center gap-1.5">
                <span>Total Tracked Time</span>
                <InfoTooltip
                  definition={METRIC_EXPLANATIONS.time_roi_total.definition}
                  hint={METRIC_EXPLANATIONS.time_roi_total.hint}
                  testId="timeroi-tooltip-total"
                />
              </span>
              <span className="text-[11px] font-sans text-slate-400 block mt-0.5">
                {METRIC_EXPLANATIONS.time_roi_total.plain}
              </span>
              <span data-testid="card-total-time" className="text-2xl font-bold text-slate-100 mt-1.5 block">
                {formatHours(summary.total_hours)}
              </span>
              <span className="text-[11px] text-slate-400 mt-1 block">
                Across {activities.length} tracked activities
              </span>
            </div>

            <div className="glass-card p-5 rounded-2xl border border-[#10B981]/35">
              <span className="text-[11px] text-slate-300 uppercase flex items-center gap-1.5">
                <span>Productive Time</span>
                <InfoTooltip
                  definition={METRIC_EXPLANATIONS.time_roi_productive.definition}
                  hint={METRIC_EXPLANATIONS.time_roi_productive.hint}
                  testId="timeroi-tooltip-productive"
                />
              </span>
              <span className="text-[11px] font-sans text-slate-400 block mt-0.5">
                {METRIC_EXPLANATIONS.time_roi_productive.plain}
              </span>
              <span data-testid="card-productive-time" className="text-2xl font-bold text-[#10B981] mt-1.5 block">
                {formatHours(summary.productive_hours)}
              </span>
              <span className="text-[11px] text-slate-400 mt-1 block">
                Non-productive: {formatHours(summary.non_productive_hours)}
              </span>
            </div>

            <div className="glass-card p-5 rounded-2xl border border-[#10B981]/35">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-300 uppercase flex items-center gap-1.5">
                  <span>Time ROI</span>
                  <InfoTooltip
                    definition={METRIC_EXPLANATIONS.time_roi_pct.definition}
                    hint={METRIC_EXPLANATIONS.time_roi_pct.hint}
                    testId="timeroi-tooltip-pct"
                  />
                </span>
                <StatusChip {...(() => {
                  const c = getStatusChip('time_roi_pct', summary.time_roi_pct);
                  return { status: c.label, tone: c.tone, rule: c.rule };
                })()} />
              </div>
              <span className="text-[11px] font-sans text-slate-400 block mt-0.5">
                {METRIC_EXPLANATIONS.time_roi_pct.plain}
              </span>
              <span data-testid="card-time-roi-pct" className="text-2xl font-bold text-emerald-300 mt-1.5 block">
                {summary.time_roi_pct}%
              </span>
              <span className="text-[11px] text-slate-400 mt-1 block">
                {formatNum(summary.total_output)} measurable outputs ({summary.overall_output_per_hour}/hr avg)
              </span>
            </div>
          </div>

          {/* Formula Box + Time Allocation Donut */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Formula Box (5 cols) */}
            <div className="lg:col-span-5 glass-card rounded-2xl p-5 border border-emerald-900/50 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 border-b border-emerald-950 pb-2.5">
                  <Calculator className="w-4 h-4 text-[#10B981]" />
                  <h3 className="text-sm font-bold text-slate-100">Time ROI Formula</h3>
                </div>

                <div className="p-3.5 rounded-xl bg-[#07110D] border border-[#10B981]/30 font-mono text-xs text-[#10B981]">
                  Time ROI = Measurable Output ÷ Time Invested
                </div>

                <div className="p-3.5 rounded-xl bg-[#07110D]/70 border border-emerald-950 space-y-1.5 text-xs">
                  <span className="text-[11px] font-semibold uppercase text-slate-400 block">
                    {codingExample.name} Example
                  </span>
                  <p className="font-mono text-slate-100">
                    {formatNum(codingExample.output_count)} {codingExample.output_unit} ÷ {formatNum(codingExample.hours)} hours ={' '}
                    <span className="text-[#10B981] font-bold">
                      {codingExample.output_per_hour} {codingExample.output_unit}/hour
                    </span>
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-[#07110D]/70 border border-emerald-950 space-y-1 text-xs">
                  <span className="text-[11px] font-semibold uppercase text-slate-400 block">
                    Productive Share Ratio
                  </span>
                  <p className="font-mono text-slate-300">
                    {formatNum(summary.productive_hours)}h ÷ {formatNum(summary.total_hours)}h × 100 ={' '}
                    <span className="text-emerald-300 font-bold">{summary.time_roi_pct}%</span>
                  </p>
                </div>
              </div>

              <div className="text-[11px] text-slate-400 flex items-center gap-1.5 pt-2 border-t border-emerald-950">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                <span>Activities with measurable output &gt; 0 count toward productive hours.</span>
              </div>
            </div>

            {/* Time Allocation Donut Chart (7 cols) */}
            <div className="lg:col-span-7 glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-4">
              <div className="flex items-center justify-between border-b border-emerald-950 pb-2.5">
                <div className="flex items-center gap-2">
                  <PieChartIcon className="w-4 h-4 text-[#10B981]" />
                  <h3 className="text-sm font-bold text-slate-100">Time Allocation Breakdown</h3>
                </div>
                <span className="text-[11px] font-mono text-slate-400">100.0% Total</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-4">
                <div className="sm:col-span-6 h-56 w-full" data-testid="time-allocation-donut">
                  <ResponsiveContainer width="100%" height="100%" debounce={120}>
                    <PieChart>
                      <Pie
                        data={activities}
                        dataKey="hours"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={56}
                        outerRadius={88}
                        paddingAngle={2}
                      >
                        {activities.map((act) => (
                          <Cell key={act.id} fill={act.color || '#10B981'} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0B1914', borderColor: '#1B3B2F', borderRadius: '10px' }}
                        formatter={(val, name, props) => [
                          `${val}h (${props?.payload?.time_share_pct ?? 0}%)`,
                          name
                        ]}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="sm:col-span-6 space-y-2">
                  {activities.map((act) => (
                    <div
                      key={act.id}
                      className="flex items-center justify-between text-xs p-2 rounded-lg bg-[#07110D]/70 border border-emerald-950"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: act.color || '#10B981' }}
                        />
                        <span className="text-slate-200 font-medium truncate">{act.name}</span>
                      </div>
                      <span className="font-mono text-slate-300 shrink-0">
                        {formatNum(act.hours)}h ({act.time_share_pct}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Activity Table + Add/Edit/Delete */}
          <div className="glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-950 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-100">Tracked Activities &amp; Output per Hour</h3>
                <p className="text-xs text-slate-400">
                  Add, edit, or delete activities. Changes persist in SQLite and recalculate Time ROI and Productivity automatically.
                </p>
              </div>
              <button
                onClick={handleResetDefaults}
                disabled={saving}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#07110D] hover:bg-emerald-950 text-slate-300 border border-emerald-900/60 text-xs font-medium transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#10B981]" />
                <span>Reset Defaults</span>
              </button>
            </div>

            {/* Add Activity Form */}
            <form onSubmit={handleAddActivity} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end p-3.5 rounded-xl bg-[#07110D]/80 border border-emerald-950">
              <div className="sm:col-span-4">
                <label className="text-[10px] font-semibold uppercase text-slate-400 block mb-1">
                  Activity Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Research"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  data-testid="add-activity-name"
                  className="w-full bg-[#0B1914] border border-emerald-900/60 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#10B981]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[10px] font-semibold uppercase text-slate-400 block mb-1">
                  Hours
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  placeholder="4"
                  value={newHours}
                  onChange={(e) => setNewHours(e.target.value)}
                  data-testid="add-activity-hours"
                  className="w-full bg-[#0B1914] border border-emerald-900/60 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#10B981]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[10px] font-semibold uppercase text-slate-400 block mb-1">
                  Output Count
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  placeholder="2"
                  value={newOutput}
                  onChange={(e) => setNewOutput(e.target.value)}
                  data-testid="add-activity-output"
                  className="w-full bg-[#0B1914] border border-emerald-900/60 rounded-lg px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#10B981]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-[10px] font-semibold uppercase text-slate-400 block mb-1">
                  Unit
                </label>
                <input
                  type="text"
                  placeholder="tasks"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  data-testid="add-activity-unit"
                  className="w-full bg-[#0B1914] border border-emerald-900/60 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#10B981]"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={saving}
                  data-testid="add-activity-submit"
                  className="w-full py-2 px-3 rounded-lg bg-[#10B981] hover:bg-emerald-400 text-[#07110D] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </form>

            {/* Activities Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[11px] uppercase font-mono text-slate-400 border-b border-emerald-950">
                  <tr>
                    <th className="py-2.5 px-3">Activity</th>
                    <th className="py-2.5 px-3">Time Invested</th>
                    <th className="py-2.5 px-3">Measurable Output</th>
                    <th className="py-2.5 px-3">Output / Hour</th>
                    <th className="py-2.5 px-3">Share</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-emerald-950/60">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        Loading Time ROI activities...
                      </td>
                    </tr>
                  ) : activities.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        No activities tracked yet. Add one above or click Reset Defaults.
                      </td>
                    </tr>
                  ) : (
                    activities.map((act) => {
                      const isEditing = editingId === act.id;
                      return (
                        <tr key={act.id} className="hover:bg-emerald-950/25 transition-colors" data-testid={`activity-row-${act.name}`}>
                          <td className="py-3 px-3 font-semibold text-slate-100">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editForm.name}
                                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                                className="bg-[#07110D] border border-[#10B981]/50 rounded px-2 py-1 text-xs text-slate-100 w-32"
                              />
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: act.color }} />
                                <span>{act.name}</span>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-3 font-mono text-slate-200">
                            {isEditing ? (
                              <input
                                type="number"
                                step="any"
                                min="0.01"
                                value={editForm.hours}
                                onChange={(e) => setEditForm({ ...editForm, hours: e.target.value })}
                                data-testid="edit-activity-hours"
                                className="bg-[#07110D] border border-[#10B981]/50 rounded px-2 py-1 text-xs font-mono text-slate-100 w-20"
                              />
                            ) : (
                              `${formatNum(act.hours)}h`
                            )}
                          </td>

                          <td className="py-3 px-3 font-mono text-slate-200">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  step="any"
                                  min="0"
                                  value={editForm.output_count}
                                  onChange={(e) => setEditForm({ ...editForm, output_count: e.target.value })}
                                  data-testid="edit-activity-output"
                                  className="bg-[#07110D] border border-[#10B981]/50 rounded px-2 py-1 text-xs font-mono text-slate-100 w-16"
                                />
                                <input
                                  type="text"
                                  value={editForm.output_unit}
                                  onChange={(e) => setEditForm({ ...editForm, output_unit: e.target.value })}
                                  className="bg-[#07110D] border border-[#10B981]/50 rounded px-2 py-1 text-xs text-slate-100 w-20"
                                />
                              </div>
                            ) : (
                              `${formatNum(act.output_count)} ${act.output_unit}`
                            )}
                          </td>

                          <td className="py-3 px-3 font-mono font-bold text-[#10B981]">
                            {act.output_per_hour} {act.output_unit}/hr
                          </td>

                          <td className="py-3 px-3 font-mono text-slate-400">
                            {act.time_share_pct}%
                          </td>

                          <td className="py-3 px-3">
                            {act.is_productive ? (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30">
                                Productive
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                                Non-Productive
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-3 text-right">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  onClick={() => handleSaveEdit(act.id)}
                                  data-testid="save-edit-activity"
                                  className="p-1.5 rounded-lg bg-[#10B981] text-[#07110D] hover:bg-emerald-400"
                                  title="Save changes"
                                  aria-label={`Save ${act.name}`}
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setEditingId(null)}
                                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                                  title="Cancel edit"
                                  aria-label="Cancel edit"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  onClick={() => startEdit(act)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-[#10B981] hover:bg-emerald-950/60"
                                  title="Edit activity"
                                  aria-label={`Edit ${act.name}`}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteActivity(act.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/40"
                                  title="Delete activity"
                                  aria-label={`Delete ${act.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* Extra Tab: SIP / Compounding Simulator (preserved) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-4">
            <div className="flex items-center gap-2 border-b border-emerald-950 pb-2.5">
              <Calculator className="w-4 h-4 text-[#10B981]" />
              <h3 className="text-sm font-bold text-slate-100">Compounding Horizon Parameters</h3>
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
              </div>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%" debounce={120}>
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
      )}
    </div>
  );
}
