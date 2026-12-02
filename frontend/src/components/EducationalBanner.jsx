import React, { useState } from 'react';
import { ShieldAlert, Info, X } from 'lucide-react';

export default function EducationalBanner() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div className="bg-gradient-to-r from-sky-950/90 via-navy-900 to-indigo-950/90 border-b border-sky-500/20 px-4 py-2.5 text-xs text-sky-200">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <ShieldAlert className="w-4 h-4 text-sky-400 shrink-0" />
          <p className="truncate sm:overflow-visible sm:whitespace-normal">
            <span className="font-semibold text-sky-300">Educational Simulation Platform:</span> Assetra does not handle real currency, execute live trades, or provide licensed financial advice. All returns, prices, and correlations are strictly simulated for academic and decision-support learning.
          </p>
        </div>
        <button
          onClick={() => setDismissed(true)}
          className="text-sky-400/80 hover:text-white p-1 rounded transition-colors shrink-0"
          title="Dismiss notification"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
