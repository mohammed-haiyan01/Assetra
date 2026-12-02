import React, { useState, useEffect } from 'react';
import {
  CheckSquare,
  Square,
  Sparkles,
  BookOpen,
  Sliders,
  ShieldCheck,
  Clock,
  Layers
} from 'lucide-react';

const DEFAULT_TASKS = [
  { id: 't1', label: 'Explore all 6 asset classes (Indian Stocks, US Stocks, Gold, MF, Forex, Crypto)', done: true, route: '/assets' },
  { id: 't2', label: 'Build and save a diversified multi-asset portfolio in Simulator', done: false, route: '/simulator' },
  { id: 't3', label: 'Inspect Pearson correlation heatmap & 1-Day VaR (95%) in Risk Analysis', done: false, route: '/risk' },
  { id: 't4', label: 'Run a What-If Scenario Comparison between balanced and growth mixes', done: false, route: '/scenarios' },
  { id: 't5', label: 'Model a 10-year Time ROI compounding horizon with inflation adjustment', done: false, route: '/time-roi' },
  { id: 't6', label: 'Ask the AI Assistant to interpret portfolio volatility and HHI score', done: false, route: '/assistant' },
];

export default function ProductivityView({
  assets,
  savedSimulations,
  currentPortfolio,
  onNavigatePath,
  onAskAI
}) {
  const [tasks, setTasks] = useState(() => {
    try {
      const saved = localStorage.getItem('assetra_productivity_tasks');
      return saved ? JSON.parse(saved) : DEFAULT_TASKS;
    } catch {
      return DEFAULT_TASKS;
    }
  });

  const [notes, setNotes] = useState(() => {
    try {
      return localStorage.getItem('assetra_research_notes') || 'Notes: Compare Gold 24K (benchmark) correlation against NVDA & BTC.';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('assetra_productivity_tasks', JSON.stringify(tasks));
    } catch {
      // ignore
    }
  }, [tasks]);

  useEffect(() => {
    try {
      localStorage.setItem('assetra_research_notes', notes);
    } catch {
      // ignore
    }
  }, [notes]);

  const toggleTask = (id) => {
    setTasks(tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  };

  const completedCount = tasks.filter((t) => t.done).length;
  const progressPct = Math.round((completedCount / tasks.length) * 100);
  const categoriesCovered = Object.keys(currentPortfolio?.category_breakdown || {}).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-[#0B1914] to-[#10241D] border border-emerald-900/50">
        <div>
          <span className="text-xs uppercase font-bold tracking-wider text-[#10B981] font-mono">
            Analyst Workflow Hub
          </span>
          <h2 className="text-xl font-bold text-slate-100 mt-1">Productivity Dashboard</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Track your multi-asset research progress, portfolio review checklist, and study notes.
          </p>
        </div>

        <button
          onClick={() => onAskAI('Give me a 4-step beginner checklist for evaluating a multi-asset portfolio before saving it.', { portfolio: currentPortfolio })}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 text-violet-300 border border-[#7C3AED]/40 text-xs font-semibold transition-colors shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5 text-violet-400" />
          <span>AI Study Coach</span>
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-mono">
        <div className="glass-card p-4 rounded-2xl border border-emerald-900/50">
          <span className="text-[10px] text-slate-400 uppercase block">Workflow Completion</span>
          <span className="text-2xl font-bold text-[#10B981] mt-1 block">{progressPct}%</span>
          <span className="text-[11px] font-sans text-slate-400">{completedCount} of {tasks.length} milestones</span>
        </div>
        <div className="glass-card p-4 rounded-2xl border border-emerald-900/50">
          <span className="text-[10px] text-slate-400 uppercase block">Saved Portfolios</span>
          <span className="text-2xl font-bold text-slate-100 mt-1 block">{(savedSimulations || []).length}</span>
          <span className="text-[11px] font-sans text-slate-400">Persisted in SQLite</span>
        </div>
        <div className="glass-card p-4 rounded-2xl border border-emerald-900/50">
          <span className="text-[10px] text-slate-400 uppercase block">Active Class Breadth</span>
          <span className="text-2xl font-bold text-emerald-300 mt-1 block">{categoriesCovered} / 6</span>
          <span className="text-[11px] font-sans text-slate-400">Asset classes in active mix</span>
        </div>
        <div className="glass-card p-4 rounded-2xl border border-emerald-900/50">
          <span className="text-[10px] text-slate-400 uppercase block">Tracked Securities</span>
          <span className="text-2xl font-bold text-violet-300 mt-1 block">{(assets || []).length}</span>
          <span className="text-[11px] font-sans text-slate-400">Across 6 asset categories</span>
        </div>
      </div>

      {/* Checklist & Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-100">Research &amp; Review Checklist</h3>
            <span className="text-xs font-mono text-[#10B981]">{progressPct}% Complete</span>
          </div>

          <div className="w-full h-2 rounded-full bg-[#07110D] overflow-hidden border border-emerald-950">
            <div className="h-full bg-[#10B981] transition-all duration-300" style={{ width: `${progressPct}%` }} />
          </div>

          <div className="space-y-2">
            {tasks.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#07110D]/70 border border-emerald-950 hover:border-[#10B981]/30 transition-colors"
              >
                <button
                  onClick={() => toggleTask(t.id)}
                  className="flex items-center gap-3 text-left flex-1 min-w-0"
                >
                  {t.done ? (
                    <CheckSquare className="w-4 h-4 text-[#10B981] shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                  <span className={`text-xs ${t.done ? 'line-through text-slate-500' : 'text-slate-200'}`}>
                    {t.label}
                  </span>
                </button>
                <button
                  onClick={() => onNavigatePath && onNavigatePath(t.route)}
                  className="text-[11px] font-mono text-[#10B981] hover:text-emerald-300 shrink-0"
                >
                  Open →
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-3">
            <h3 className="text-sm font-bold text-slate-100">Research Scratchpad (Auto-Saved)</h3>
            <textarea
              rows={7}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Write down portfolio observations, volatility targets, or questions for the AI tutor..."
              className="w-full bg-[#07110D] border border-emerald-900/60 rounded-xl p-3 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#10B981]"
            />
          </div>

          <div className="glass-card rounded-2xl p-5 border border-emerald-900/50 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Quick Launch</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button onClick={() => onNavigatePath('/simulator')} className="p-2.5 rounded-xl bg-[#07110D] border border-emerald-900/50 hover:border-[#10B981]/50 flex items-center gap-2 text-slate-200">
                <Sliders className="w-3.5 h-3.5 text-[#10B981]" /> Simulator
              </button>
              <button onClick={() => onNavigatePath('/risk')} className="p-2.5 rounded-xl bg-[#07110D] border border-emerald-900/50 hover:border-[#10B981]/50 flex items-center gap-2 text-slate-200">
                <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" /> Risk Check
              </button>
              <button onClick={() => onNavigatePath('/time-roi')} className="p-2.5 rounded-xl bg-[#07110D] border border-emerald-900/50 hover:border-[#10B981]/50 flex items-center gap-2 text-slate-200">
                <Clock className="w-3.5 h-3.5 text-[#10B981]" /> Time ROI
              </button>
              <button onClick={() => onNavigatePath('/learning')} className="p-2.5 rounded-xl bg-[#07110D] border border-emerald-900/50 hover:border-[#10B981]/50 flex items-center gap-2 text-slate-200">
                <BookOpen className="w-3.5 h-3.5 text-[#10B981]" /> Learning
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
