import React from 'react';
import { X, Coins, Sparkles } from 'lucide-react';
import RiskBadge from './RiskBadge';
import DataSourceBadge from './DataSourceBadge';
import AssetPriceChart from './AssetPriceChart';
import { LivePriceValue, LiveMetaRow, WatchlistStarButton } from './LivePriceComponents';

export default function AssetDetailModal({
  assetDetail,
  onClose,
  onAskAI,
  onAddToSimulation
}) {
  if (!assetDetail) return null;

  return (
    <div
      data-testid="asset-detail-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div className="glass-card bg-navy-900 border border-slate-700/80 rounded-2xl w-full max-w-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        <div className="p-5 border-b border-slate-800 flex items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xl font-bold text-slate-100">{assetDetail.symbol}</span>
              <RiskBadge level={assetDetail.risk_level} />
              <span className="text-xs font-mono text-slate-300 bg-slate-800 px-2 py-0.5 rounded">
                {assetDetail.category}
              </span>
              <DataSourceBadge dataSource={assetDetail.data_source} provider={assetDetail.source_provider} />
            </div>
            <h3 className="text-sm text-slate-300 mt-1">{assetDetail.name}</h3>
          </div>

          <div className="flex items-center gap-2">
            <WatchlistStarButton symbol={assetDetail.symbol} size="md" />
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Close asset modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Quick stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-950/70 p-4 rounded-xl border border-slate-800">
            <div>
              <span className="text-[11px] text-slate-500 uppercase font-mono block">
                {assetDetail.price_label}
              </span>
              <LivePriceValue
                symbol={assetDetail.symbol}
                fallbackPrice={assetDetail.current_price}
                currency={assetDetail.currency}
                category={assetDetail.category}
                className="text-base font-bold text-slate-100 block"
              />
              <LiveMetaRow
                symbol={assetDetail.symbol}
                category={assetDetail.category}
                dataSource={assetDetail.data_source}
                compact
              />
              <span className="text-[10px] text-slate-500 block mt-1">
                Prices may be delayed. For education only.
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 uppercase font-mono block">Ann. Volatility</span>
              <span className="text-base font-bold font-mono text-amber-400 block">
                {assetDetail.volatility_1y}%
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 uppercase font-mono block">Historical CAGR</span>
              <span className="text-base font-bold font-mono text-emerald-400 block">
                {assetDetail.cagr_3y >= 0 ? '+' : ''}{assetDetail.cagr_3y}%
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 uppercase font-mono block">Max Drawdown</span>
              <span className="text-base font-bold font-mono text-rose-400 block">
                {assetDetail.max_drawdown}%
              </span>
            </div>
          </div>

          {/* Multi-Range Line/Candlestick Chart with Live Tick Append */}
          <AssetPriceChart assetDetail={assetDetail} />

          {/* Asset-Class Specific Metadata */}
          {assetDetail.asset_metadata && Object.keys(assetDetail.asset_metadata).length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-emerald-400" />
                <span>Asset-Class Specific Specifications</span>
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
                  <span className="text-[10px] text-slate-500 uppercase font-mono block">Unit / Quantity</span>
                  <span className="text-xs font-semibold text-slate-200">{assetDetail.unit_label}</span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
                  <span className="text-[10px] text-slate-500 uppercase font-mono block">Scale / Cap</span>
                  <span className="text-xs font-semibold text-slate-200">{assetDetail.market_cap_or_aum || 'Benchmark'}</span>
                </div>
                {Object.entries(assetDetail.asset_metadata).map(([k, v]) => (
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
              {assetDetail.description}
            </p>
          </div>
        </div>

        <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
          {onAskAI && (
            <button
              onClick={() => {
                const sym = assetDetail.symbol;
                onClose();
                onAskAI(`Explain the risk profile, calendar, and metrics of ${sym} (${assetDetail.category}).`, { asset: sym });
              }}
              className="flex items-center gap-1.5 text-xs text-violet-400 hover:text-violet-300 font-medium"
            >
              <Sparkles className="w-4 h-4 text-[#7C3AED]" />
              <span>Ask AI About {assetDetail.symbol}</span>
            </button>
          )}

          {onAddToSimulation && (
            <button
              onClick={() => {
                const sym = assetDetail.symbol;
                onClose();
                onAddToSimulation(sym);
              }}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors"
            >
              Add {assetDetail.symbol} to Portfolio Simulator
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
