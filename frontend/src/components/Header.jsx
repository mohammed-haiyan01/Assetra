import React from 'react';
import { Sparkles, RefreshCw, Menu, User } from 'lucide-react';
import DataSourceBadge from './DataSourceBadge';

export default function Header({
  activeTab,
  onRefresh,
  currentPortfolio,
  marketOverview,
  currentUser,
  onOpenAI,
  onOpenLogin,
  onOpenMobileMenu,
  isTouchOnly = false
}) {
  const titles = {
    dashboard: 'Executive Financial Dashboard',
    plan: 'Personalized Educational Plan',
    assets: 'Multi-Asset Information Hub',
    simulator: 'Unified Portfolio Simulator',
    risk: 'Quantitative Risk Analysis',
    scenarios: 'What-If Scenario Comparison',
    'time-roi': 'Time ROI & Compounding',
    productivity: 'Productivity Dashboard',
    'ml-insights': 'Machine Learning Insights',
    assistant: 'AI Financial Assistant & Tutor',
    learning: 'Financial Learning Center',
    settings: 'Platform Settings & Preferences',
    login: 'Learner Profile Sign-In'
  };

  const ccySymbol = currentPortfolio?.currency === 'USD' ? '$' : '₹';
  const hasAnySynthetic = (marketOverview?.synthetic_data_assets || 0) > 0;
  const realCount = marketOverview?.real_data_assets || 0;

  return (
    <header className="h-16 bg-[#0B1914]/90 backdrop-blur-md border-b border-emerald-950 px-4 sm:px-6 flex items-center justify-between shrink-0 gap-3">
      <div className="flex items-center gap-3 min-w-0">
        {/* Hamburger visible below 768px (md:hidden) or on touch-only devices */}
        <button
          onClick={onOpenMobileMenu}
          className={`${isTouchOnly ? 'inline-flex' : 'md:hidden'} p-2 rounded-xl text-slate-300 hover:text-white hover:bg-emerald-950 transition-colors`}
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <h1 className="text-base sm:text-lg font-semibold text-slate-100 tracking-tight truncate">
          {titles[activeTab] || 'Assetra Platform'}
        </h1>

        <span className="hidden lg:inline-flex items-center text-xs font-mono text-[#10B981] bg-[#10B981]/10 border border-[#10B981]/30 px-2.5 py-0.5 rounded-full shrink-0">
          Virtual Capital: {ccySymbol}{currentPortfolio?.initial_amount ? currentPortfolio.initial_amount.toLocaleString() : '1,00,000'}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {realCount > 0 && !hasAnySynthetic ? (
          <div className="hidden sm:flex">
            <DataSourceBadge dataSource="real" provider="yfinance + AMFI mfapi.in" />
          </div>
        ) : (
          <div className="hidden sm:flex">
            <DataSourceBadge dataSource="synthetic" provider={marketOverview?.data_notice} />
          </div>
        )}

        <button
          onClick={onOpenAI}
          className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 text-violet-300 border border-[#7C3AED]/40 transition-colors shadow-sm"
        >
          <Sparkles className="w-3.5 h-3.5 text-violet-400" />
          <span className="hidden sm:inline">Ask AI</span>
        </button>

        <button
          onClick={onOpenLogin}
          className="flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg bg-[#07110D] hover:bg-emerald-950 text-slate-300 border border-emerald-900/60 transition-colors"
          title="Learner Sign In / Profile"
        >
          <User className="w-3.5 h-3.5 text-[#10B981]" />
          <span className="hidden sm:inline">{currentUser?.name || 'Sign In'}</span>
        </button>

        {onRefresh && (
          <button
            onClick={onRefresh}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-emerald-950 transition-colors"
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
