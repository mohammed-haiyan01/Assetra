import React, { useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';

export default function EducationalBanner() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div className="bg-gradient-to-r from-[#0B1914] via-[#10241D] to-[#1A1330] border-b border-[#10B981]/20 px-4 py-2 text-xs text-emerald-100">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <ShieldAlert className="w-4 h-4 text-[#10B981] shrink-0" />
          <p className="truncate sm:overflow-visible sm:whitespace-normal">
            <span className="font-semibold text-[#10B981]">Educational Simulation Platform:</span> Assetra does not handle real money, execute live trades, or guarantee returns. Historical analytics and AI explanations are strictly for learning.
          </p>
        </div>
        <button
          onClick={() => setDismissed(true)}
          className="text-emerald-400/80 hover:text-white p-1 rounded transition-colors shrink-0"
          title="Dismiss notification"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
