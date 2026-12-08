import React, { useEffect, useState } from 'react';
import {
  Search,
  Activity,
  PlusCircle,
  Star
} from 'lucide-react';
import RiskBadge from '../components/RiskBadge';
import DataSourceBadge from '../components/DataSourceBadge';
import AssetDetailModal from '../components/AssetDetailModal';
import {
  LiveStreamControls,
  LivePriceValue,
  LiveMetaRow,
  WatchlistStarButton
} from '../components/LivePriceComponents';
import { useLiveQuotes } from '../context/LiveQuotesContext';
import { api } from '../services/api';
import { formatMoney } from '../utils/formatters';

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
  const { quotes, fxRateUsdInr, watchlist, registerScreenSymbols } = useLiveQuotes();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAssetDetail, setSelectedAssetDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const assetMap = {};
  (assets || []).forEach((a) => {
    assetMap[a.symbol] = a;
  });

  const filteredAssets = (assets || []).filter((a) => {
    const matchesCat = selectedCategory === 'all' || a.category.toLowerCase() === selectedCategory.toLowerCase();
    const matchesSearch =
      a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.category.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  useEffect(() => {
    const visibleSyms = [
      ...filteredAssets.map((a) => a.symbol),
      ...watchlist,
      selectedAssetDetail?.symbol
    ].filter(Boolean);
    registerScreenSymbols(visibleSyms);
  }, [filteredAssets, watchlist, selectedAssetDetail?.symbol, registerScreenSymbols]);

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
      <LiveStreamControls />

      {/* Watchlist Strip (non-glass-card container so grid card selectors remain unambiguous) */}
      <section
        data-testid="explore-watchlist-panel"
        className="rounded-2xl bg-[#0D1F18]/90 border border-emerald-900/60 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-mono">
              My Watchlist ({watchlist.length} saved in SQLite)
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            Click the star on any asset below to pin or remove it.
          </span>
        </div>

        {watchlist.length === 0 ? (
          <p className="text-xs text-slate-400 py-1">
            No assets starred yet. Use the ★ button on any card to save it to your Watchlist.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {watchlist.map((sym) => {
              const a = assetMap[sym];
              if (!a) return null;
              const q = quotes[sym];
              const chgPct = q?.change_pct ?? a.change_24h_pct;
              const pos = chgPct >= 0;
              return (
                <div
                  key={sym}
                  data-testid={`explore-watchlist-item-${sym}`}
                  onClick={() => openAssetModal(sym)}
                  className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 hover:border-emerald-500/40 cursor-pointer transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-xs text-slate-100">{sym}</span>
                    <div className="flex items-center gap-1.5">
                      <span className={`text-[11px] font-mono font-semibold ${pos ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {pos ? '+' : ''}{Number(chgPct).toFixed(2)}%
                      </span>
                      <WatchlistStarButton symbol={sym} />
                    </div>
                  </div>
                  <LivePriceValue
                    symbol={sym}
                    fallbackPrice={a.current_price}
                    currency={a.currency}
                    category={a.category}
                    className="text-sm font-bold text-slate-100 mt-1"
                  />
                  <LiveMetaRow symbol={sym} category={a.category} compact />
                </div>
              );
            })}
          </div>
        )}
      </section>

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
                  <div className="flex items-center gap-1.5 shrink-0">
                    <WatchlistStarButton symbol={asset.symbol} />
                    <RiskBadge level={asset.risk_level} />
                  </div>
                </div>

                {/* Native Price / NAV / Exchange Rate + INR Equivalent */}
                <div className="mt-4 flex items-baseline justify-between border-b border-slate-800/80 pb-3">
                  <div>
                    <span className="text-[11px] text-slate-400 block">
                      {asset.price_label || 'Market Price'}
                    </span>
                    <LivePriceValue
                      symbol={asset.symbol}
                      fallbackPrice={asset.current_price}
                      currency={asset.currency}
                      category={asset.category}
                      className="text-xl font-bold text-slate-100"
                    />
                    {asset.currency !== 'INR' && (
                      <span className="text-[10px] font-mono text-slate-400 block mt-0.5">
                        ≈ {formatMoney(quotes[asset.symbol]?.price_in_inr ?? (quotes[asset.symbol] ? quotes[asset.symbol].price * fxRateUsdInr : asset.price_in_inr), 'INR')} (INR eq.)
                      </span>
                    )}
                    <LiveMetaRow symbol={asset.symbol} category={asset.category} />
                  </div>
                  <div className="text-right">
                    {(() => {
                      const chgPct = quotes[asset.symbol]?.change_pct ?? asset.change_24h_pct;
                      return (
                        <span className={`text-xs font-mono font-semibold ${chgPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {chgPct >= 0 ? '+' : ''}{Number(chgPct).toFixed(2)}%
                        </span>
                      );
                    })()}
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

      {/* Asset Detail & Historical Price/NAV/FX Modal (shared component) */}
      <AssetDetailModal
        assetDetail={selectedAssetDetail}
        onClose={() => setSelectedAssetDetail(null)}
        onAskAI={onAskAI}
        onAddToSimulation={onAddToSimulation}
      />
    </div>
  );
}
