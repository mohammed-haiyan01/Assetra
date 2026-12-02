import React from 'react';
import {
  ShieldAlert,
  GraduationCap,
  Calculator,
  Cpu,
  Layers,
  CheckCircle2,
  Lock,
  Code
} from 'lucide-react';

export default function AboutView() {
  const steps = [
    {
      step: '01',
      title: 'LEARN',
      desc: 'Understand foundational asset classes: Equities, Sovereign Gold, Mutual Funds, Forex, and Cryptocurrencies. Review their real-world risk and return characteristics.'
    },
    {
      step: '02',
      title: 'ANALYZE',
      desc: 'Inspect quantitative risk metrics powered by Python, Pandas, and NumPy: Annualized standard deviation, Sharpe ratios, Value at Risk, and Pearson correlation matrices.'
    },
    {
      step: '03',
      title: 'SIMULATE',
      desc: 'Construct virtual investment portfolios with zero financial risk. Rebalance capital allocations dynamically and backtest performance over a 252-day business trading cycle.'
    },
    {
      step: '04',
      title: 'UNDERSTAND',
      desc: 'Bridge mathematical calculations with natural-language AI insights. Learn why non-correlated assets protect against severe drawdowns and how risk efficiency is measured.'
    }
  ];

  const formulas = [
    {
      title: 'Compound Annual Growth Rate (CAGR)',
      formula: 'CAGR = (End Value / Start Value)^(252 / N) - 1',
      explanation: 'Computes smoothed annual compounding return over business trading days.'
    },
    {
      title: 'Annualized Volatility (σ)',
      formula: 'σ_ann = StdDev(Daily Returns) × √252',
      explanation: 'Quantifies annual dispersion of price fluctuations using standard deviation.'
    },
    {
      title: 'Sharpe Ratio (S)',
      formula: 'S = (CAGR - Risk-Free Rate) / σ_ann',
      explanation: 'Measures return earned in excess of sovereign risk-free rate per unit of volatility.'
    },
    {
      title: 'Herfindahl-Hirschman Concentration Index (HHI)',
      formula: 'HHI = Σ (w_i)^2',
      explanation: 'Evaluates capital concentration. Lower values represent optimal diversification.'
    }
  ];

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Hero Banner */}
      <div className="p-8 rounded-3xl bg-gradient-to-r from-navy-900 via-slate-900 to-emerald-950/40 border border-slate-800 text-center space-y-3">
        <span className="text-xs font-mono font-semibold uppercase tracking-widest text-emerald-400 bg-emerald-950/70 border border-emerald-800/60 px-3 py-1 rounded-full">
          Educational Mission
        </span>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-100 tracking-tight">
          Assetra — AI Financial Analysis Platform
        </h2>
        <p className="text-xs sm:text-sm text-slate-400 max-w-2xl mx-auto leading-relaxed">
          An interactive, decision-support financial simulation platform built to empower learners, retail investors, and students with transparent quantitative risk assessment.
        </p>
      </div>

      {/* 4 Pillars: LEARN -> ANALYZE -> SIMULATE -> UNDERSTAND */}
      <div>
        <h3 className="text-sm font-bold uppercase tracking-wider text-slate-300 mb-4 flex items-center gap-2">
          <GraduationCap className="w-4 h-4 text-emerald-400" />
          <span>The Assetra Educational Framework</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {steps.map((st) => (
            <div key={st.step} className="glass-card rounded-2xl p-5 border border-slate-800 relative space-y-2">
              <span className="text-3xl font-black font-mono text-slate-700/60 block">{st.step}</span>
              <h4 className="text-sm font-bold text-emerald-400">{st.title}</h4>
              <p className="text-xs text-slate-400 leading-relaxed">{st.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Mathematical Methodology */}
      <div className="glass-card rounded-2xl p-6 border border-slate-800 space-y-4">
        <div className="flex items-center gap-2">
          <Calculator className="w-5 h-5 text-cyan-400" />
          <h3 className="text-base font-bold text-slate-100">Mathematical & Quantitative Methodology</h3>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          All numerical calculations in Assetra are calculated in Python using <strong>Pandas</strong> and <strong>NumPy</strong>. The AI assistant strictly interprets verified calculated values and does not hallucinate numerical statistics.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          {formulas.map((f) => (
            <div key={f.title} className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
              <span className="text-xs font-bold text-slate-200">{f.title}</span>
              <div className="p-2 rounded bg-slate-900 border border-slate-800 font-mono text-xs text-cyan-300">
                {f.formula}
              </div>
              <p className="text-[11px] text-slate-400">{f.explanation}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Regulatory & Safety Disclaimers */}
      <div className="p-6 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-3">
        <div className="flex items-center gap-2 font-bold text-sm text-amber-300">
          <ShieldAlert className="w-5 h-5 text-amber-400" />
          <span>Important Academic & Regulatory Disclaimers</span>
        </div>
        <div className="space-y-1.5 leading-relaxed text-amber-200/90">
          <p>
            • <strong>No Real Money:</strong> Assetra is an educational sandbox. No real fiat money or cryptocurrency is accepted, held, or traded.
          </p>
          <p>
            • <strong>No Trade Execution:</strong> The platform does not connect to brokerages, exchanges, or clearinghouses.
          </p>
          <p>
            • <strong>No Financial Advice:</strong> Outputs from the simulator and AI tutor do not constitute registered investment advice under SEBI, SEC, or FCA guidelines.
          </p>
          <p>
            • <strong>Past Performance Caveat:</strong> Historical price simulations and backtests do not guarantee or predict future market outcomes.
          </p>
        </div>
      </div>

      {/* Technology Stack */}
      <div className="glass-card rounded-2xl p-6 border border-slate-800 space-y-3">
        <div className="flex items-center gap-2">
          <Code className="w-5 h-5 text-emerald-400" />
          <h3 className="text-base font-bold text-slate-100">Technology Architecture</h3>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-center font-mono text-xs pt-1">
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="font-bold text-slate-200 block">React 18</span>
            <span className="text-[10px] text-slate-500">Frontend UI</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="font-bold text-slate-200 block">Tailwind CSS</span>
            <span className="text-[10px] text-slate-500">Styling</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="font-bold text-slate-200 block">FastAPI</span>
            <span className="text-[10px] text-slate-500">Python REST API</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="font-bold text-slate-200 block">NumPy / Pandas</span>
            <span className="text-[10px] text-slate-500">Quant Analytics</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="font-bold text-slate-200 block">Recharts</span>
            <span className="text-[10px] text-slate-500">Visualizations</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="font-bold text-slate-200 block">SQLite</span>
            <span className="text-[10px] text-slate-500">SQLAlchemy DB</span>
          </div>
        </div>
      </div>
    </div>
  );
}
