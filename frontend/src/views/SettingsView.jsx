import React, { useState } from 'react';
import {
  Settings as SettingsIcon,
  Sliders,
  Database,
  ShieldCheck,
  PanelLeft,
  CheckCircle2,
  RefreshCw,
  Radio
} from 'lucide-react';
import { api } from '../services/api';

export default function SettingsView({
  settings,
  onUpdateSettings,
  assets,
  savedSimulations,
  onRefreshData,
  onRevokeConsent
}) {
  const [refreshingLive, setRefreshingLive] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState('');

  const categoriesCount = new Set((assets || []).map((a) => a.category)).size;
  const realCount = (assets || []).filter((a) => a.data_source === 'real').length;
  const syntheticCount = (assets || []).length - realCount;

  const handleRefreshLive = async () => {
    setRefreshingLive(true);
    setRefreshMsg('');
    try {
      const res = await api.refreshMarketData();
      setRefreshMsg(`Market sync complete: ${res.real_count} live series, ${res.synthetic_count} synthetic demo series.`);
      if (onRefreshData) await onRefreshData();
    } catch (err) {
      setRefreshMsg(`Refresh error: ${err.message}`);
    } finally {
      setRefreshingLive(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="p-6 rounded-2xl bg-gradient-to-r from-navy-900 to-slate-900 border border-slate-800">
        <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-emerald-400">
          <SettingsIcon className="w-4 h-4" />
          <span>Platform Configuration</span>
        </div>
        <h2 className="text-2xl font-bold text-slate-100 mt-1">Assetra Settings &amp; Preferences</h2>
        <p className="text-xs text-slate-400 mt-1">
          Configure simulation currency defaults, layout behavior, and live market data synchronization.
        </p>
      </div>

      {/* Simulation Preferences */}
      <div className="glass-card rounded-2xl p-6 border border-slate-800 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
          <Sliders className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-bold text-slate-100">Simulation &amp; Interface Preferences</h3>
        </div>

        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
            <div>
              <span className="text-xs font-semibold text-slate-200 block">Default Simulator Base Currency</span>
              <span className="text-[11px] text-slate-400">
                USD assets convert automatically to INR using historical USD/INR rates
              </span>
            </div>
            <select
              value={settings.defaultCurrency}
              onChange={(e) => onUpdateSettings({ ...settings, defaultCurrency: e.target.value })}
              className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
            >
              <option value="INR">INR (₹ Indian Rupee)</option>
              <option value="USD">USD ($ US Dollar)</option>
            </select>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
            <div className="flex items-start gap-2.5">
              <PanelLeft className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <span className="text-xs font-semibold text-slate-200 block">Compact Icon-Only Sidebar</span>
                <span className="text-[11px] text-slate-400">
                  Collapse left navigation bar to icons with hover tooltips on desktop screens
                </span>
              </div>
            </div>
            <button
              onClick={() => onUpdateSettings({ ...settings, sidebarCollapsed: !settings.sidebarCollapsed })}
              className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                settings.sidebarCollapsed
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 border border-slate-700'
              }`}
            >
              {settings.sidebarCollapsed ? 'Collapsed' : 'Expanded'}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <span className="text-xs font-semibold text-slate-200 block">Show Top Educational Disclaimer Strip</span>
                <span className="text-[11px] text-slate-400">
                  Displays reminder that Assetra is educational only and executes no real trades
                </span>
              </div>
            </div>
            <button
              onClick={() => onUpdateSettings({ ...settings, showBanner: !settings.showBanner })}
              className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                settings.showBanner
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              {settings.showBanner ? 'Visible' : 'Hidden'}
            </button>
          </div>

          {onRevokeConsent && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-950/60 border border-slate-800">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <span className="text-xs font-semibold text-slate-200 block">Educational Advisory Consent</span>
                  <span className="text-[11px] text-slate-400">
                    Re-open the mandatory Educational &amp; Risk Advisory consent agreement screen
                  </span>
                </div>
              </div>
              <button
                onClick={onRevokeConsent}
                className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-colors"
              >
                Review Consent Gate
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Data Transparency & Live Sync */}
      <div className="glass-card rounded-2xl p-6 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-slate-100">Dataset &amp; Live Market Data Diagnostics</h3>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={handleRefreshLive}
              disabled={refreshingLive}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium disabled:opacity-50"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>{refreshingLive ? 'Fetching Live Feeds...' : 'Sync Live Market Data'}</span>
            </button>
            <button
              onClick={onRefreshData}
              className="flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 font-medium"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reload</span>
            </button>
          </div>
        </div>

        {refreshMsg && (
          <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/30 text-xs text-emerald-300">
            {refreshMsg}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-[10px] text-slate-500 uppercase block">Asset Classes</span>
            <span className="text-lg font-bold text-emerald-400">{categoriesCount}</span>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-[10px] text-slate-500 uppercase block">Live Series</span>
            <span className="text-lg font-bold text-cyan-400">{realCount}</span>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-[10px] text-slate-500 uppercase block">Demo Series</span>
            <span className="text-lg font-bold text-amber-400">{syntheticCount}</span>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <span className="text-[10px] text-slate-500 uppercase block">Saved Portfolios</span>
            <span className="text-lg font-bold text-slate-100">{(savedSimulations || []).length}</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-300 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Data Labeling Policy:</strong> Assetra tries live sources first (<code>yfinance</code> for Indian/US stocks, Gold, Forex, Crypto; <code>mfapi.in</code> for AMFI Mutual Fund NAVs; <code>CoinGecko</code> fallback). Any series whose live source is unavailable automatically falls back and is tagged <code>data_source = &quot;synthetic&quot;</code> with a visible <strong>Demo data</strong> badge.
          </p>
        </div>
      </div>
    </div>
  );
}
