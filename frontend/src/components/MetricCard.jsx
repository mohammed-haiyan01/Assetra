import React from 'react';

export default function MetricCard({ title, value, subtext, icon: Icon, badge, badgeColor, trend, isSimulated = true }) {
  let badgeClasses = 'bg-slate-800 text-slate-300';
  if (badgeColor === 'emerald') badgeClasses = 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30';
  if (badgeColor === 'amber') badgeClasses = 'bg-amber-500/15 text-amber-400 border border-amber-500/30';
  if (badgeColor === 'rose') badgeClasses = 'bg-rose-500/15 text-rose-400 border border-rose-500/30';
  if (badgeColor === 'cyan') badgeClasses = 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/30';

  return (
    <div className="glass-card rounded-2xl p-5 hover:border-slate-600/60 transition-all duration-200 relative overflow-hidden group">
      <div className="flex items-start justify-between">
        <div>
          <span className="text-xs font-medium text-slate-400 tracking-wider uppercase flex items-center gap-1.5">
            {title}
            {isSimulated && (
              <span className="text-[10px] text-slate-500 font-mono lowercase bg-slate-800/80 px-1.5 py-0.2 rounded">sim</span>
            )}
          </span>
          <h3 className="text-2xl font-bold text-slate-100 mt-1 tracking-tight font-mono">{value}</h3>
        </div>
        {Icon && (
          <div className="w-10 h-10 rounded-xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center text-slate-300 group-hover:text-emerald-400 group-hover:border-emerald-500/30 transition-colors">
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between text-xs">
        <span className="text-slate-400">{subtext}</span>
        {badge && (
          <span className={`px-2 py-0.5 rounded-full font-medium text-[11px] ${badgeClasses}`}>
            {badge}
          </span>
        )}
      </div>
    </div>
  );
}
