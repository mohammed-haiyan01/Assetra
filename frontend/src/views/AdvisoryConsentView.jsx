import React, { useState } from 'react';
import { ShieldAlert, CheckCircle2, TrendingUp, Lock, ArrowRight } from 'lucide-react';

export default function AdvisoryConsentView({ onAccept }) {
  const [ackEducational, setAckEducational] = useState(false);
  const [ackNoGuarantee, setAckNoGuarantee] = useState(false);
  const [ackSynthetic, setAckSynthetic] = useState(false);

  const allChecked = ackEducational && ackNoGuarantee && ackSynthetic;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!allChecked) return;
    if (onAccept) onAccept();
  };

  return (
    <div className="min-h-screen w-full bg-[#07110D] text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl glass-card rounded-3xl p-6 sm:p-8 border border-[#10B981]/25 shadow-2xl space-y-6">
        {/* Brand Header */}
        <div className="flex items-center gap-3 pb-4 border-b border-emerald-950">
          <div className="w-11 h-11 rounded-2xl bg-[#10B981] flex items-center justify-center shadow-lg shadow-[#10B981]/25 shrink-0">
            <TrendingUp className="w-6 h-6 text-[#07110D] stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-extrabold tracking-tight text-white">ASSETRA</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#7C3AED]/20 text-violet-300 border border-[#7C3AED]/40">
                Advisory Consent Gate
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Educational Financial Analysis &amp; Multi-Asset Investment Simulator
            </p>
          </div>
        </div>

        {/* Notice Box */}
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 text-xs text-amber-200">
          <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1 leading-relaxed">
            <span className="font-bold text-amber-300 block text-sm">
              Important Educational &amp; Non-Advisory Disclosure
            </span>
            <p>
              Before entering Assetra, please review and accept our educational operating boundaries. Assetra is a virtual analytics and learning sandbox — not a brokerage, wallet, or SEBI/SEC-registered investment advisor.
            </p>
          </div>
        </div>

        {/* Consent Checkboxes */}
        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#07110D]/80 border border-emerald-900/50 hover:border-[#10B981]/40 cursor-pointer transition-colors">
            <input
              type="checkbox"
              checked={ackEducational}
              onChange={(e) => setAckEducational(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#10B981] rounded cursor-pointer shrink-0"
              data-testid="consent-checkbox-1"
            />
            <span className="text-xs text-slate-300 leading-relaxed">
              <strong className="text-slate-100">No Real Money or Live Trades:</strong> I understand Assetra does not handle real funds, connect to live exchanges/brokers, or execute real transactions.
            </span>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#07110D]/80 border border-emerald-900/50 hover:border-[#10B981]/40 cursor-pointer transition-colors">
            <input
              type="checkbox"
              checked={ackNoGuarantee}
              onChange={(e) => setAckNoGuarantee(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#10B981] rounded cursor-pointer shrink-0"
              data-testid="consent-checkbox-2"
            />
            <span className="text-xs text-slate-300 leading-relaxed">
              <strong className="text-slate-100">No Guaranteed Returns or Financial Advice:</strong> I acknowledge that historical simulations and AI Assistant explanations are strictly educational and do not predict future returns.
            </span>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#07110D]/80 border border-emerald-900/50 hover:border-[#10B981]/40 cursor-pointer transition-colors">
            <input
              type="checkbox"
              checked={ackSynthetic}
              onChange={(e) => setAckSynthetic(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#10B981] rounded cursor-pointer shrink-0"
              data-testid="consent-checkbox-3"
            />
            <span className="text-xs text-slate-300 leading-relaxed">
              <strong className="text-slate-100">Data Source Transparency:</strong> I understand live feeds (<code>yfinance</code>, <code>mfapi.in</code>, <code>CoinGecko</code>) are used where available, and fallback series are visibly badged as <strong>Demo data</strong>.
            </span>
          </label>

          <div className="pt-3 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#10B981]" />
              Consent is saved locally in your browser session.
            </span>

            <button
              type="submit"
              disabled={!allChecked}
              data-testid="consent-accept-btn"
              className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-[#07110D] font-bold text-xs transition-all flex items-center justify-center gap-2 shadow-lg shadow-[#10B981]/20"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>I Understand &amp; Enter Assetra</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
