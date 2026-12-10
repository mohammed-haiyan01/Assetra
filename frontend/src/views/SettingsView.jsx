import React, { useEffect, useState } from 'react';
import {
  Settings as SettingsIcon,
  Sliders,
  Database,
  ShieldCheck,
  PanelLeft,
  CheckCircle2,
  RefreshCw,
  Radio,
  PlugZap,
  KeyRound
} from 'lucide-react';
import { FreshnessBadge } from '../components/LivePriceComponents';
import { api } from '../services/api';

function ProviderStatusPill({ status }) {
  if (status === 'Connected') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
        Connected
      </span>
    );
  }
  if (status === 'Fallback') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/15 text-amber-300 border border-amber-500/35">
        Fallback
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
      Not configured
    </span>
  );
}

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
  const [providerRows, setProviderRows] = useState([]);
  const [providersLoading, setProvidersLoading] = useState(false);
  const [brokerToken, setBrokerToken] = useState('');
  const [brokerBusy, setBrokerBusy] = useState(false);
  const [brokerMsg, setBrokerMsg] = useState('');
  const [brokerError, setBrokerError] = useState('');

  const loadProviders = async () => {
    setProvidersLoading(true);
    try {
      const data = await api.getProvidersStatus();
      setProviderRows(data.providers || []);
    } catch {
      // ignore transiently
    } finally {
      setProvidersLoading(false);
    }
  };

  useEffect(() => {
    loadProviders();
  }, []);

  const categoriesCount = new Set((assets || []).map((a) => a.category)).size;
  const realCount = (assets || []).filter((a) => a.data_source === 'real').length;
  const syntheticCount = (assets || []).length - realCount;

  const indianRow = providerRows.find((r) => r.asset_class === 'Indian Stocks');
  const brokerTokenConnected = Boolean(indianRow?.broker_token_connected);

  const handleRefreshLive = async () => {
    setRefreshingLive(true);
    setRefreshMsg('');
    try {
      const res = await api.refreshMarketData();
      setRefreshMsg(`Market sync complete: ${res.real_count} real historical series, ${res.synthetic_count} synthetic demo series.`);
      if (onRefreshData) await onRefreshData();
      await loadProviders();
    } catch (err) {
      setRefreshMsg(`Refresh error: ${err.message}`);
    } finally {
      setRefreshingLive(false);
    }
  };

  const handleConnectBroker = async (e) => {
    e.preventDefault();
    setBrokerBusy(true);
    setBrokerMsg('');
    setBrokerError('');
    const submittedToken = brokerToken;
    setBrokerToken('');
    try {
      const res = await api.connectBrokerToken(submittedToken);
      setBrokerMsg(res.message || 'Broker session connected.');
      if (res.providers) setProviderRows(res.providers);
    } catch (err) {
      setBrokerError(err.message || 'Unable to connect broker session.');
    } finally {
      setBrokerBusy(false);
    }
  };

  const handleDisconnectBroker = async () => {
    setBrokerBusy(true);
    setBrokerMsg('');
    setBrokerError('');
    try {
      const res = await api.disconnectBrokerToken();
      setBrokerMsg(res.message || 'Broker disconnected.');
      if (res.providers) setProviderRows(res.providers);
    } catch (err) {
      setBrokerError(err.message || 'Unable to disconnect broker.');
    } finally {
      setBrokerBusy(false);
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
          Configure simulation currency defaults, layout behavior, real-time price providers, and market synchronization.
        </p>
      </div>

      {/* Pluggable Real-Time Price Providers & Freshness Table */}
      <div
        data-testid="settings-providers-panel"
        className="glass-card rounded-2xl p-6 border border-slate-800 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <PlugZap className="w-4 h-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-100">Live Price Providers by Asset Class</h3>
              <p className="text-[11px] text-slate-400">
                Real-time streams activate only when keys exist in backend <code>.env</code>; otherwise Assetra falls back cleanly to delayed sources.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadProviders}
            disabled={providersLoading}
            className="flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${providersLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Providers</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table data-testid="providers-status-table" className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px]">
                <th className="py-2.5 px-3">Asset Class</th>
                <th className="py-2.5 px-3">Provider</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Freshness</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {providerRows.map((row) => (
                <tr
                  key={row.asset_class}
                  data-testid={`provider-row-${row.asset_class.toLowerCase().replace(/\s+/g, '-')}`}
                >
                  <td className="py-2.5 px-3 font-semibold text-slate-200">{row.asset_class}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-300">
                    <div>{row.provider}</div>
                    {row.realtime_option && (
                      <div className="text-[10px] text-slate-500 mt-0.5">{row.realtime_option}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <ProviderStatusPill status={row.status} />
                  </td>
                  <td className="py-2.5 px-3">
                    <FreshnessBadge freshness={row.freshness} compact />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Connect Broker (Daily Token) Skeleton for Indian Stocks & Gold ETFs */}
        <div
          data-testid="broker-connect-panel"
          className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <KeyRound className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
              <div>
                <span className="text-xs font-semibold text-slate-200 block">
                  Connect broker (Upstox / Angel One SmartAPI daily token)
                </span>
                <span className="text-[11px] text-slate-400">
                  API credentials are read solely from backend <code>.env</code>. Your daily access token stays in backend memory and is never saved to browser storage or logs.
                </span>
              </div>
            </div>
            {brokerTokenConnected && (
              <button
                type="button"
                data-testid="broker-disconnect-btn"
                onClick={handleDisconnectBroker}
                disabled={brokerBusy}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium"
              >
                Disconnect
              </button>
            )}
          </div>

          <form onSubmit={handleConnectBroker} className="flex flex-wrap items-center gap-2">
            <input
              type="password"
              data-testid="broker-token-input"
              value={brokerToken}
              onChange={(e) => setBrokerToken(e.target.value)}
              placeholder="Paste daily Upstox / SmartAPI access token (backend-only)"
              autoComplete="off"
              className="flex-1 min-w-[220px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              data-testid="broker-connect-btn"
              disabled={brokerBusy || !brokerToken.trim()}
              className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-semibold disabled:opacity-50"
            >
              {brokerBusy ? 'Connecting...' : 'Connect broker'}
            </button>
          </form>

          {brokerMsg && (
            <div data-testid="broker-status-msg" className="text-xs text-emerald-300 bg-emerald-950/50 border border-emerald-500/30 rounded-lg px-3 py-2">
              {brokerMsg}
            </div>
          )}
          {brokerError && (
            <div data-testid="broker-error-msg" className="text-xs text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-lg px-3 py-2">
              {brokerError}
            </div>
          )}
        </div>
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
                <span className="text-xs font-semibold text-slate-200 block">Pin Navigation Sidebar Open</span>
                <span className="text-[11px] text-slate-400">
                  Keep the left navigation bar pinned expanded on desktop instead of auto-collapsing to icons
                </span>
              </div>
            </div>
            <button
              onClick={() => onUpdateSettings({ ...settings, sidebarPinned: !settings.sidebarPinned })}
              className={`px-4 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                settings.sidebarPinned
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 border border-slate-700'
              }`}
            >
              {settings.sidebarPinned ? 'Pinned Open' : 'Auto-Collapse'}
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
            <strong>Data Labeling Policy:</strong> Assetra tries real sources first (<code>Coinbase WebSocket</code> + <code>CoinGecko</code> for Crypto, <code>yfinance</code> delayed feeds for Stocks/Gold/Forex, <code>mfapi.in</code> for AMFI Mutual Fund NAVs, plus optional <code>Finnhub</code>/<code>Upstox</code>/<code>Twelve Data</code> real-time feeds when configured in backend <code>.env</code>). Any unavailable series falls back cleanly with a visible label.
          </p>
        </div>
      </div>
    </div>
  );
}
