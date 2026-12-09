import React, { useState } from 'react';
import {
  BookOpen,
  GraduationCap,
  Calculator,
  Sparkles,
  ShieldAlert,
  TrendingUp,
  Globe,
  Coins,
  Layers,
  DollarSign,
  Cpu
} from 'lucide-react';
import { CATEGORY_COLORS } from '../utils/formatters';
import AboutView from './AboutView';

const TUTOR_CHIPS = [
  'What is portfolio diversification?',
  'Explain volatility in simple terms.',
  'How does adding gold reduce overall portfolio volatility?',
  'What are the risks of investing heavily in cryptocurrency?',
  'Why is Sharpe Ratio better than raw return alone?'
];

const ASSET_GUIDES = [
  {
    name: 'Indian Stocks',
    icon: TrendingUp,
    pricing: 'Corporate-Action-Adjusted Close (INR)',
    calendar: 'NSE / BSE — 252 trading days/yr',
    units: 'Shares',
    risk: 'Moderate to High (16%–22% Vol)',
    summary: 'Ownership equity in Indian blue-chip corporations. Historical prices adjust for splits, bonuses, and mergers so return series stay mathematically continuous.',
    role: 'Primary domestic growth engine and long-term inflation-beating capital compounder.',
    question: 'How do Indian stocks like Reliance and TCS fit into a diversified multi-asset portfolio?'
  },
  {
    name: 'US Stocks',
    icon: Globe,
    pricing: 'Adjusted Close (USD) + USD/INR FX Conversion',
    calendar: 'NASDAQ / NYSE — 252 trading days/yr',
    units: 'Shares (fractional supported)',
    risk: 'Moderate to High (20%–40% Vol)',
    summary: 'Global technology and AI leaders traded in US Dollars. For INR-based investors, returns reflect both US stock performance and USD/INR currency movements.',
    role: 'Geographic diversification and exposure to global innovation sectors.',
    question: 'How does currency exchange rate affect US stock returns for an Indian investor?'
  },
  {
    name: 'Gold',
    icon: Coins,
    pricing: '24K Bullion Benchmark (/gram) & Gold ETF Price (INR)',
    calendar: 'Bullion / MCX — 252 trading days/yr',
    units: 'Grams / ETF Units',
    risk: 'Low (10%–12% Vol)',
    summary: 'Gold 24K (benchmark), derived from COMEX gold futures × USD/INR, not an actual Sovereign Gold Bond, plus liquid Gold ETFs tracked in demat accounts.',
    role: 'Portfolio shock absorber during equity drawdowns and monetary inflation hedge.',
    question: 'How does adding gold reduce overall portfolio volatility?'
  },
  {
    name: 'Mutual Funds',
    icon: Layers,
    pricing: 'End-of-Day Net Asset Value (NAV in INR)',
    calendar: 'AMFI NAV — 252 business days/yr',
    units: 'MF Units',
    risk: 'Moderate to High (14%–21% Vol)',
    summary: 'Pooled investment vehicles priced once daily via Net Asset Value (NAV). Includes low-cost passive Index Funds (0.15% TER) and active Flexi/Mid-cap funds.',
    role: 'Instant intra-class diversification without single-stock concentration risk.',
    question: 'What is the difference between an Index Mutual Fund NAV and a stock market price?'
  },
  {
    name: 'Forex',
    icon: DollarSign,
    pricing: 'Spot Exchange Rate (e.g. USD/INR, EUR/INR, GBP/USD)',
    calendar: 'Global Interbank 24x5 — 260 days/yr',
    units: 'Base Currency Units (USD, EUR, GBP)',
    risk: 'Low (4%–8% Vol)',
    summary: 'Currency pairs quoting the value of one sovereign currency against another, driven by interest rate differentials, trade balances, and central bank policy.',
    role: 'Low-volatility macro stabilizer and hedge against domestic currency depreciation.',
    question: 'Why are Forex pairs like USD/INR lower volatility than stocks or crypto?'
  },
  {
    name: 'Cryptocurrencies',
    icon: Cpu,
    pricing: '24/7 Spot Price (USD) + FX Conversion',
    calendar: 'Global 24/7 — 365 days/yr',
    units: 'Coins / Tokens (BTC, ETH, SOL)',
    risk: 'Very High (60%–85% Vol)',
    summary: 'Decentralized digital assets trading continuously 365 days a year without weekend market closures, resulting in √365 volatility scaling.',
    role: 'Small satellite allocation (2%–10%) for asymmetric return potential; dangerous if over-weighted.',
    question: 'What are the risks of investing heavily in cryptocurrency?'
  }
];

const FORMULAS = [
  {
    title: 'Compound Annual Growth Rate (CAGR)',
    formula: 'CAGR = (End Value / Start Value)^(T_ann / N) - 1',
    explanation: 'Annualized return calibrated to each asset class calendar (T_ann = 252, 260, or 365).'
  },
  {
    title: 'Annualized Volatility (σ)',
    formula: 'σ_ann = StdDev(Daily Returns) × √T_ann',
    explanation: 'Measures annualized price dispersion. Multi-asset portfolios use the full K×K covariance matrix.'
  },
  {
    title: 'Sharpe Ratio (S)',
    formula: 'S = (CAGR - Risk-Free Rate) / σ_ann',
    explanation: 'Evaluates excess return earned above the 6.5% sovereign benchmark per unit of risk.'
  },
  {
    title: 'Herfindahl Concentration Index (HHI)',
    formula: 'HHI = Σ (w_i)^2   |   Div Score = 100 × [1 - (HHI - 1/N)/(1 - 1/N)]',
    explanation: 'Quantifies capital concentration; mapped to a 0–100 Diversification Score.'
  }
];

export default function LearningView({ onAskAI, onNavigate }) {
  const [selectedGuide, setSelectedGuide] = useState(ASSET_GUIDES[0]);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header Banner */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-navy-900 via-slate-900 to-emerald-950/40 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-emerald-400" />
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400">
              Assetra Academy
            </span>
          </div>
          <h2 className="text-2xl font-bold text-slate-100 mt-1">Financial Learning Center</h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">
            Master how each of the 6 asset classes works, how units and calendars differ, and how quantitative risk mathematics protect your capital.
          </p>
        </div>

        <button
          onClick={() => onNavigate('simulator')}
          className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors shrink-0"
        >
          Practice in Simulator
        </button>
      </div>

      {/* Interactive 6 Asset Class Curriculum */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2 px-1">
            Select Asset Class Module
          </h3>
          {ASSET_GUIDES.map((guide) => {
            const Icon = guide.icon;
            const active = selectedGuide.name === guide.name;
            const color = CATEGORY_COLORS[guide.name] || '#10b981';
            return (
              <button
                key={guide.name}
                onClick={() => setSelectedGuide(guide)}
                className={`w-full flex items-center justify-between p-3.5 rounded-xl border text-left transition-all ${
                  active
                    ? 'bg-slate-900 border-emerald-500/40 text-slate-100 shadow-md'
                    : 'bg-navy-900/70 border-slate-800/80 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${color}20`, color }}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold block">{guide.name}</span>
                    <span className="text-[10px] text-slate-500 font-mono">{guide.calendar}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Module Detail */}
        <div className="lg:col-span-8 glass-card rounded-2xl p-6 border border-slate-800 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div>
                <span className="text-[11px] font-mono uppercase text-cyan-400">Asset Class Deep-Dive</span>
                <h3 className="text-xl font-bold text-slate-100">{selectedGuide.name}</h3>
              </div>
              <span className="text-xs font-mono px-3 py-1 rounded-full bg-slate-800 text-amber-300 border border-slate-700">
                {selectedGuide.risk}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono text-xs">
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                <span className="text-[10px] text-slate-500 uppercase block">Pricing Convention</span>
                <span className="text-slate-200 font-semibold mt-0.5 block">{selectedGuide.pricing}</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                <span className="text-[10px] text-slate-500 uppercase block">Market Calendar</span>
                <span className="text-cyan-300 font-semibold mt-0.5 block">{selectedGuide.calendar}</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                <span className="text-[10px] text-slate-500 uppercase block">Holding Units</span>
                <span className="text-emerald-300 font-semibold mt-0.5 block">{selectedGuide.units}</span>
              </div>
            </div>

            <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
              <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="font-bold text-slate-100 block mb-1">How It Works:</span>
                <p>{selectedGuide.summary}</p>
              </div>

              <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-500/20">
                <span className="font-bold text-emerald-300 block mb-1">Role in a Multi-Asset Portfolio:</span>
                <p className="text-slate-300">{selectedGuide.role}</p>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <button
              onClick={() => onNavigate('assets')}
              className="text-xs text-slate-300 hover:text-white underline underline-offset-2"
            >
              Browse {selectedGuide.name} in Explore Assets
            </button>

            <button
              onClick={() => onAskAI(selectedGuide.question)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 text-violet-300 border border-[#7C3AED]/40 text-xs font-medium transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-violet-400" />
              <span>Ask AI Tutor About {selectedGuide.name}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Quantitative Formulas */}
      <div className="glass-card rounded-2xl p-6 border border-slate-800 space-y-4">
        <div className="flex items-center gap-2">
          <Calculator className="w-5 h-5 text-emerald-400" />
          <h3 className="text-base font-bold text-slate-100">Quantitative Formulas Used by Assetra</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {FORMULAS.map((f) => (
            <div key={f.title} className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
              <span className="text-xs font-bold text-slate-200">{f.title}</span>
              <div className="p-2 rounded bg-slate-900 border border-slate-800 font-mono text-xs text-emerald-300">
                {f.formula}
              </div>
              <p className="text-[11px] text-slate-400">{f.explanation}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Educational & Synthetic Data Disclaimer + Reused About Assetra Content */}
      <div className="glass-card rounded-2xl p-6 border border-slate-800 space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#7C3AED]" />
          <h3 className="text-sm font-bold text-slate-100">Quick AI Financial Tutor Topics</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          {TUTOR_CHIPS.map((chip) => (
            <button
              key={chip}
              onClick={() => onAskAI(chip)}
              className="text-xs px-3 py-1.5 rounded-xl bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 text-violet-300 border border-[#7C3AED]/40 transition-colors"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      {/* Reused About Assetra Educational Framework, Methodology & Disclaimers */}
      <AboutView />
    </div>
  );
}
