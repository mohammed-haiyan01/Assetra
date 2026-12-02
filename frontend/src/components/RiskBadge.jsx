import React from 'react';

export default function RiskBadge({ level }) {
  const normalized = (level || '').toLowerCase();
  
  let styles = 'bg-slate-800 text-slate-300 border-slate-700';
  let dotColor = 'bg-slate-400';

  if (normalized.includes('low') || normalized.includes('conservative')) {
    styles = 'bg-emerald-950/70 text-emerald-400 border-emerald-800/60';
    dotColor = 'bg-emerald-400';
  } else if (normalized.includes('mod') || normalized.includes('balance')) {
    styles = 'bg-sky-950/70 text-sky-400 border-sky-800/60';
    dotColor = 'bg-sky-400';
  } else if (normalized.includes('very high') || normalized.includes('aggressive')) {
    styles = 'bg-rose-950/70 text-rose-400 border-rose-800/60';
    dotColor = 'bg-rose-400';
  } else if (normalized.includes('high') || normalized.includes('growth')) {
    styles = 'bg-amber-950/70 text-amber-400 border-amber-800/60';
    dotColor = 'bg-amber-400';
  }

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${styles}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dotColor} animate-pulse`} />
      {level || 'Moderate'}
    </span>
  );
}
