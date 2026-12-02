import React from 'react';
import { Sparkles, RefreshCw, Menu, Database } from 'lucide-react';

export default function Header({
  activeTab,
  onRefresh,
  currentPortfolio,
  onOpenAI,
  onOpenMobileMenu
}) {
  const titles = {
    dashboard: 'Executive Financial Dashboard',
    assets: 'Multi-Asset Information Hub',
    simulator: 'Unified Portfolio Simulator',
    risk: 'Quantitative Risk Analysis',
    scenarios: 'What-If Scenario Comparison',
    assistant: 'AI Financial Assistant & Tutor',
    learning: 'Financial Learning Center',
    settings: 'Platform Settings & Preferences'
  };

  const ccySymbol = currentPortfolio?.currency === 'USD' ? '$' : '₹';

  return (
    <header className="h-16 bg-navy-900/85 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 flex items-center justify-between shrink-0 gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <h1 className="text-base sm:text-lg font-semibold text-slate-100 tracking-tight truncate">
          {titles[activeTab] || 'Assetra Platform'}
        </h1>

        <span className="hidden md:inline-flex items-center text-xs font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2.5 py-0.5 rounded-full shrink-0">
          Virtual Capital: {ccySymbol}{currentPortfolio?.initial_amount ? currentPortfolio.initial_amount.toLocaleString() : '1,00,000'}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <span className="hidden xl:inline-flex items-center gap-1.5 text-[11px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2.5 py-1 rounded-lg">
          <Database className="w-3 h-3" />
          Synthetic Demo Data
        </span>

        <button
          onClick={onOpenAI}
          className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 transition-colors shadow-sm"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Ask AI</span>
        </button>

        {onRefresh && (
          <button
            onClick={onRefresh}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
            title="Refresh Platform Data"
            aria-label="Refresh Platform Data"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>
  );
}
