import React, { useState } from 'react';
import { HelpCircle, Info, X } from 'lucide-react';

export function StatusChip({ status = 'Okay', tone = 'amber', rule = '', testId }) {
  let classes = 'bg-amber-500/15 text-amber-300 border-amber-500/35';
  if (tone === 'emerald' || status === 'Good') {
    classes = 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
  } else if (tone === 'rose' || status === 'Watch out') {
    classes = 'bg-rose-500/15 text-rose-300 border-rose-500/35';
  }

  return (
    <span
      data-testid={testId || `status-chip-${status.toLowerCase().replace(/\s+/g, '-')}`}
      title={rule || `Threshold status: ${status}`}
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border whitespace-nowrap ${classes}`}
    >
      {status}
    </span>
  );
}

export function InfoTooltip({ definition, hint, testId = 'info-tooltip-btn' }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hovered || focused || pinned;

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        data-testid={testId}
        aria-label={`More info: ${definition}`}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setPinned(true);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setPinned(false);
        }}
        className="inline-flex items-center justify-center w-4 h-4 rounded-full text-slate-400 hover:text-emerald-300 focus:text-emerald-300 focus:outline-none focus:ring-1 focus:ring-emerald-400 transition-colors"
      >
        <Info className="w-3.5 h-3.5" />
      </button>

      {open && (
        <div
          role="tooltip"
          data-testid="info-tooltip-popover"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-60 p-2.5 rounded-xl bg-[#0B1914] border border-emerald-700/70 shadow-2xl z-50 text-left normal-case tracking-normal font-sans pointer-events-none"
        >
          <p className="text-[11px] text-slate-200 leading-relaxed">{definition}</p>
          {hint && (
            <p className="text-[10px] font-semibold text-emerald-300 mt-1.5 pt-1.5 border-t border-emerald-900/70">
              {hint}
            </p>
          )}
        </div>
      )}
    </span>
  );
}

export function HowToReadPanel({ guide, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  if (!guide) return null;

  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <button
          type="button"
          data-testid="how-to-read-btn"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-950/70 hover:bg-emerald-900/60 text-emerald-200 border border-emerald-800/70 text-xs font-medium transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5 text-emerald-400" />
          <span>{open ? 'Hide guide' : 'How to read this page'}</span>
        </button>
      </div>

      {open && (
        <div
          data-testid="how-to-read-panel"
          className="rounded-2xl bg-[#0B1914]/95 border border-emerald-500/30 p-4 space-y-2.5 text-xs shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-emerald-950 pb-2">
            <span className="font-bold text-emerald-300 flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-emerald-400" />
              {guide.title}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded text-slate-400 hover:text-white"
              aria-label="Close guide"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="space-y-1.5 text-slate-300 list-disc pl-5 leading-relaxed">
            {guide.items.map((pt, idx) => (
              <li key={idx}>{pt}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
