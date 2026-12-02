import React, { useState } from 'react';
import { LogIn, User, Mail, ShieldCheck, ArrowRight, Sparkles, TrendingUp } from 'lucide-react';

export default function LoginView({ currentUser, onLogin, onContinueGuest }) {
  const [name, setName] = useState(currentUser?.name || '');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      setError('Please enter both your display name and email to sign in, or continue as Demo Learner.');
      return;
    }
    setError('');
    if (onLogin) {
      onLogin({
        name: name.trim(),
        email: email.trim(),
        role: 'Educational Learner',
        signedInAt: new Date().toISOString()
      });
    }
  };

  return (
    <div className="max-w-lg mx-auto py-8">
      <div className="glass-card rounded-3xl p-6 sm:p-8 border border-[#10B981]/25 shadow-2xl space-y-6">
        <div className="flex items-center justify-between border-b border-emerald-950 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#10B981] flex items-center justify-center shadow-lg shadow-[#10B981]/20">
              <TrendingUp className="w-5 h-5 text-[#07110D] stroke-[2.5]" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">Learner Profile Sign-In</h2>
              <p className="text-xs text-slate-400">Local educational session — no password or real brokerage auth</p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#7C3AED]/20 text-violet-300 border border-[#7C3AED]/40">
            <Sparkles className="w-2.5 h-2.5" />
            Sandbox
          </span>
        </div>

        {currentUser && (
          <div className="p-3.5 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 text-xs text-emerald-300 flex items-center justify-between">
            <div>
              <span className="block font-semibold">Active Session: {currentUser.name}</span>
              <span className="text-[11px] text-emerald-400/80 font-mono">{currentUser.email}</span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#10B981]/20 text-emerald-300">Signed In</span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-[11px] font-semibold uppercase text-slate-400 block mb-1.5">
              Display Name
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="w-full bg-[#07110D] border border-emerald-900/60 rounded-xl pl-9 pr-3 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#10B981]"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold uppercase text-slate-400 block mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="learner@assetra.edu"
                className="w-full bg-[#07110D] border border-emerald-900/60 rounded-xl pl-9 pr-3 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#10B981]"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-[#10B981] hover:bg-emerald-400 text-[#07110D] font-bold text-xs transition-colors flex items-center justify-center gap-2 shadow-lg shadow-[#10B981]/20"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In to Workspace</span>
          </button>
        </form>

        <div className="pt-3 border-t border-emerald-950 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
            Stored locally only.
          </span>

          <button
            type="button"
            onClick={onContinueGuest}
            className="text-xs font-medium text-[#10B981] hover:text-emerald-300 flex items-center gap-1"
          >
            <span>Continue as Demo Learner</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
