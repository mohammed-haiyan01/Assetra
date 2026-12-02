import React, { useState } from 'react';
import {
  Search,
  Activity,
  Sparkles,
  X,
  PlusCircle,
  Calendar,
  Database,
  Coins
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import RiskBadge from '../components/RiskBadge';
import DataSourceBadge from '../components/DataSourceBadge';
import { api } from '../services/api';
import { formatNativeAssetPrice, formatMoney } from '../utils/formatters';

const CATEGORIES = [
  { id: 'all', label: 'All Asset Classes' },
  { id: 'Indian Stocks', label: 'Indian Stocks' },
  { id: 'US Stocks', label: 'US Stocks' },
  { id: 'Gold', label: 'Gold' },
  { id: 'Mutual Funds', label: 'Mutual Funds' },
  { id: 'Forex', label: 'Forex / Currencies' },
  { id: 'Cryptocurrencies', label: 'Cryptocurrencies' },
];

export default function ExploreAssetsView({ assets, onAddToSimulation, onAskAI }) {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAssetDetail, setSelectedAssetDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const filteredAssets = (assets || []).filter((a) => {
    const matchesCat = selectedCategory === 'all' || a.category.toLowerCase() === selectedCategory.toLowerCase();
    const matchesSearch =
      a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.category.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  const openAssetModal = async (symbol) => {
    setLoadingDetail(true);
    try {
      const detail = await api.getAssetDetail(symbol);
      setSelectedAssetDetail(detail);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingDetail(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header and Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-100">Multi-Asset Information Hub</h2>
            <DataSourceBadge
              dataSource={(assets || []).some((a) => a.data_source === 'synthetic') ? 'synthetic' : 'real'}
              provider="yfinance + AMFI mfapi.in"
            />
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Explore 18 assets across 6 asset classes with native currencies, market calendars, and asset-specific metrics.
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search symbol, name, or class..."
            className="w-full bg-navy-900 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
          />
        </div>
      </div>

      {/* Category Filter Tabs (All + 6 Asset Classes) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
        {CATEGORIES.map((cat) => {
          const count = cat.id === 'all'
            ? (assets || []).length
            : (assets || []).filter((a) => a.category.toLowerCase() === cat.id.toLowerCase()).length;
          return (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all flex items-center gap-1.5 ${
                selectedCategory === cat.id
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                  : 'bg-navy-900 text-slate-400 border border-slate-800 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              <span>{cat.label}</span>
              <span className="text-[10px] font-mono opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Asset Cards Grid */}
      {filteredAssets.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center border border-slate-800 text-xs text-slate-400">
          No assets match your current search or category filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredAssets.map((asset) => (
            <div
              key={asset.symbol}
              className="glass-card rounded-2xl p-5 border border-slate-800 hover:border-slate-700 transition-all flex flex-col justify-between group"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-base text-slate-100 group-hover:text-emerald-400 transition-colors">
                        {asset.symbol}
                      </span>
                      <span className="text-[10px] font-mono uppercase bg-slate-800/80 text-slate-300 px-2 py-0.5 rounded">
                        {asset.category}
                      </span>
                      <DataSourceBadge dataSource={asset.data_source} provider={asset.source_provider} compact />
                    </div>
                    <h3 className="text-xs font-medium text-slate-300 mt-1 line-clamp-1">{asset.name}</h3>
                  </div>
                  <RiskBadge level={asset.risk_level} />
                </div>

                {/* Native Price / NAV / Exchange Rate + INR Equivalent */}
                <div className="mt-4 flex items-baseline justify-between border-b border-slate-800/80 pb-3">
                  <div>
                    <span className="text-[11px] text-slate-400 block">
                      {asset.price_label || 'Synthetic Price'}
                    </span>
                    <span className="text-xl font-bold font-mono text-slate-100">
                      {formatNativeAssetPrice(asset.current_price, asset.currency)}
                    </span>
                    {asset.currency !== 'INR' && (
                      <span className="text-[10px] font-mono text-slate-400 block mt-0.5">
                        ≈ {formatMoney(asset.price_in_inr, 'INR')} (INR eq.)
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <span className={`text-xs font-mono font-semibold ${asset.change_24h_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {asset.change_24h_pct >= 0 ? '+' : ''}{asset.change_24h_pct}%
                    </span>
                    <span className="text-[10px] text-slate-500 block">1D Change</span>
                    <span className="text-[10px] font-mono text-cyan-400/80 block mt-0.5">
                      Unit: {asset.unit_label}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-400 my-3 line-clamp-2 leading-relaxed">
                  {asset.description}
                </p>

                {/* Metrics Grid */}
                <div className="grid grid-cols-3 gap-2 bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80 text-center font-mono">
                  <div>
                    <span className="text-[10px] text-slate-500 block uppercase">Ann. Vol</span>
                    <span className="text-xs font-semibold text-amber-400">{asset.volatility_1y}%</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block uppercase">1Y CAGR</span>
                    <span className={`text-xs font-semibold ${asset.cagr_3y >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {asset.cagr_3y >= 0 ? '+' : ''}{asset.cagr_3y}%
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block uppercase">Sharpe</span>
                    <span className="text-xs font-semibold text-cyan-400">{asset.sharpe_ratio}</span>
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400 px-1 font-mono">
                  <span>{asset.expense_or_pe || 'Standard'}</span>
                  <span>{asset.market_calendar || '252d'}</span>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2">
                <button
                  onClick={() => openAssetModal(asset.symbol)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
                >
                  <Activity className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{loadingDetail ? 'Loading...' : 'Chart & Metrics'}</span>
                </button>

                <button
                  onClick={() => onAddToSimulation && onAddToSimulation(asset.symbol)}
                  className="flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-xs font-medium transition-colors"
                  title="Add this asset directly to Portfolio Simulator"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Add to Portfolio</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Asset Detail & Historical Price/NAV/FX Modal */}
      {selectedAssetDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="glass-card bg-navy-900 border border-slate-700/80 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="p-5 border-b border-slate-800 flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xl font-bold text-slate-100">{selectedAssetDetail.symbol}</span>
                  <RiskBadge level={selectedAssetDetail.risk_level} />
                  <span className="text-xs font-mono text-slate-300 bg-slate-800 px-2 py-0.5 rounded">
                    {selectedAssetDetail.category}
                  </span>
                  <DataSourceBadge dataSource={selectedAssetDetail.data_source} provider={selectedAssetDetail.source_provider} />
                </div>
                <h3 className="text-sm text-slate-300 mt-1">{selectedAssetDetail.name}</h3>
              </div>

              <button
                onClick={() => setSelectedAssetDetail(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                aria-label="Close asset modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {/* Quick stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-950/70 p-4 rounded-xl border border-slate-800">
                <div>
                  <span className="text-[11px] text-slate-500 uppercase font-mono block">
                    {selectedAssetDetail.price_label}
                  </span>
                  <span className="text-base font-bold font-mono text-slate-100 block">
                    {formatNativeAssetPrice(selectedAssetDetail.current_price, selectedAssetDetail.currency)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 uppercase font-mono block">Ann. Volatility</span>
                  <span className="text-base font-bold font-mono text-amber-400 block">
                    {selectedAssetDetail.volatility_1y}%
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 uppercase font-mono block">Historical CAGR</span>
                  <span className="text-base font-bold font-mono text-emerald-400 block">
                    {selectedAssetDetail.cagr_3y >= 0 ? '+' : ''}{selectedAssetDetail.cagr_3y}%
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 uppercase font-mono block">Max Drawdown</span>
                  <span className="text-base font-bold font-mono text-rose-400 block">
                    {selectedAssetDetail.max_drawdown}%
                  </span>
                </div>
              </div>

              {/* Historical Chart */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                    Historical {selectedAssetDetail.price_label} ({selectedAssetDetail.trading_days_per_year}d {selectedAssetDetail.data_source === 'real' ? 'Live Series' : 'Synthetic Demo Series'})
                  </h4>
                  <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                    {selectedAssetDetail.market_calendar}
                  </span>
                </div>
                <div className="h-60 w-full bg-slate-950/40 p-2 rounded-xl border border-slate-800">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={selectedAssetDetail.historical_prices || []}>
                      <defs>
                        <linearGradient id="assetPriceGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10B981" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="date" stroke="#475569" fontSize={10} tickLine={false} />
                      <YAxis stroke="#475569" fontSize={10} tickLine={false} domain={['auto', 'auto']} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0B1914', borderColor: '#1B3B2F', borderRadius: '8px' }}
                        formatter={(val) => [formatNativeAssetPrice(val, selectedAssetDetail.currency), selectedAssetDetail.price_label]}
                      />
                      <Area type="monotone" dataKey="close_price" stroke="#10B981" strokeWidth={2} fillOpacity={1} fill="url(#assetPriceGrad)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Asset-Class Specific Metadata */}
              {selectedAssetDetail.asset_metadata && Object.keys(selectedAssetDetail.asset_metadata).length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Asset-Class Specific Specifications</span>
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
                      <span className="text-[10px] text-slate-500 uppercase font-mono block">Unit / Quantity</span>
                      <span className="text-xs font-semibold text-slate-200">{selectedAssetDetail.unit_label}</span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
                      <span className="text-[10px] text-slate-500 uppercase font-mono block">Scale / Cap</span>
                      <span className="text-xs font-semibold text-slate-200">{selectedAssetDetail.market_cap_or_aum || 'Benchmark'}</span>
                    </div>
                    {Object.entries(selectedAssetDetail.asset_metadata).map(([k, v]) => (
                      <div key={k} className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
                        <span className="text-[10px] text-slate-500 uppercase font-mono block">
                          {k.replace(/_/g, ' ')}
                        </span>
                        <span className="text-xs font-semibold text-slate-200">{String(v)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Financial Profile</h4>
                <p className="text-xs text-slate-300 leading-relaxed bg-slate-900/60 p-4 rounded-xl border border-slate-800">
                  {selectedAssetDetail.description}
                </p>
              </div>
            </div>

            <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
              <button
                onClick={() => {
                  const sym = selectedAssetDetail.symbol;
                  setSelectedAssetDetail(null);
                  onAskAI(`Explain the risk profile, calendar, and metrics of ${sym} (${selectedAssetDetail.category}).`, { asset: sym });
                }}
                className="flex items-center gap-1.5 text-xs text-violet-400 hover:text-violet-300 font-medium"
              >
                <Sparkles className="w-4 h-4 text-[#7C3AED]" />
                <span>Ask AI About {selectedAssetDetail.symbol}</span>
              </button>

              <button
                onClick={() => {
                  const sym = selectedAssetDetail.symbol;
                  setSelectedAssetDetail(null);
                  if (onAddToSimulation) onAddToSimulation(sym);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors"
              >
                Add {selectedAssetDetail.symbol} to Portfolio Simulator
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
