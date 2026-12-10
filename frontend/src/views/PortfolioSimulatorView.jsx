import React, { useState, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Save,
  Sparkles,
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  Layers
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
import {
  LiveStreamControls,
  LivePriceValue,
  LiveMetaRow,
  WatchlistStarButton
} from '../components/LivePriceComponents';
import { useLiveQuotes } from '../context/LiveQuotesContext';
import { api } from '../services/api';
import {
  CATEGORY_ORDER,
  CATEGORY_COLORS,
  formatMoney,
  formatNativeAssetPrice,
  currencySymbol,
  computeLivePortfolioSummary
} from '../utils/formatters';

export default function PortfolioSimulatorView({
  allAssets,
  currentPortfolio,
  savedSimulations,
  pendingAssetToAdd,
  onClearPendingAsset,
  pendingPlan,
  onClearPendingPlan,
  onSavePortfolio,
  onSelectPortfolio,
  onDeletePortfolio,
  onAskAI,
  defaultCurrency = 'INR'
}) {
  const { quotes, fxRateUsdInr, registerScreenSymbols } = useLiveQuotes();
  const [portfolioName, setPortfolioName] = useState('Global 6-Asset Portfolio');
  const [baseCurrency, setBaseCurrency] = useState(defaultCurrency);
  const [initialAmount, setInitialAmount] = useState(100000);
  const [allocationMode, setAllocationMode] = useState('weight'); // 'weight' | 'amount'
  const [allocations, setAllocations] = useState([
    { symbol: 'RELIANCE', weight: 20, amount: 20000 },
    { symbol: 'AAPL', weight: 20, amount: 20000 },
    { symbol: 'NIFTY50_INDEX', weight: 20, amount: 20000 },
    { symbol: 'GOLD_SGB', weight: 20, amount: 20000 },
    { symbol: 'USDINR', weight: 10, amount: 10000 },
    { symbol: 'BTC', weight: 10, amount: 10000 }
  ]);
  const [assetToAdd, setAssetToAdd] = useState('');
  const [simulationResult, setSimulationResult] = useState(currentPortfolio);
  const [isSimulating, setIsSimulating] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Sync editor when user selects a saved portfolio from Dashboard or Saved list
  const loadPortfolioIntoEditor = (portfolio) => {
    if (!portfolio || !portfolio.allocations) return;
    setPortfolioName(portfolio.name || 'Saved Multi-Asset Portfolio');
    setBaseCurrency(portfolio.currency || 'INR');
    setInitialAmount(portfolio.initial_amount || 100000);
    setAllocations(
      portfolio.allocations.map((a) => ({
        symbol: a.symbol,
        weight: Number(a.weight_pct),
        amount: Number(a.allocated_amount)
      }))
    );
    setSimulationResult(portfolio);
    setErrorMsg('');
  };

  useEffect(() => {
    if (currentPortfolio && currentPortfolio.allocations?.length > 0) {
      loadPortfolioIntoEditor(currentPortfolio);
    }
  }, [currentPortfolio?.id]);

  // Handle asset added from Explore Assets view
  useEffect(() => {
    if (!pendingAssetToAdd) return;
    setAllocations((prev) => {
      if (prev.some((it) => it.symbol === pendingAssetToAdd)) {
        setErrorMsg(`${pendingAssetToAdd} is already in your portfolio basket.`);
        return prev;
      }
      setErrorMsg('');
      return [...prev, { symbol: pendingAssetToAdd, weight: 0, amount: 0 }];
    });
    if (onClearPendingAsset) onClearPendingAsset();
  }, [pendingAssetToAdd]);

  // Handle Personalized Plan opened in Simulator
  useEffect(() => {
    if (!pendingPlan || !pendingPlan.items?.length) return;
    const amt = Number(pendingPlan.amount_inr || 20000);
    setPortfolioName(pendingPlan.name || 'Personalized Plan');
    setBaseCurrency('INR');
    setInitialAmount(amt);
    setAllocationMode('weight');
    setAllocations(
      pendingPlan.items.map((it) => ({
        symbol: it.symbol,
        weight: Number(it.weight_pct),
        amount: Math.round(((Number(it.weight_pct) || 0) / 100.0) * amt * 100) / 100
      }))
    );
    setSimulationResult(null);
    setErrorMsg('');
    setSaveSuccess(`Loaded '${pendingPlan.name || 'Personalized Plan'}' into Simulator. Click Simulate & Save to persist.`);
    if (onClearPendingPlan) onClearPendingPlan();
  }, [pendingPlan]);

  useEffect(() => {
    registerScreenSymbols(allocations.map((a) => a.symbol));
  }, [allocations, registerScreenSymbols]);

  const assetMap = {};
  (allAssets || []).forEach((a) => {
    assetMap[a.symbol] = a;
  });

  const getPriceInBase = (asset) => {
    if (!asset) return 1;
    const fxSpot = assetMap['USDINR']?.current_price || asset.fx_rate_to_inr || 92.98;
    if (baseCurrency === 'USD') {
      return asset.currency === 'INR' ? asset.current_price / fxSpot : asset.current_price;
    }
    return asset.currency === 'USD' ? asset.current_price * fxSpot : asset.current_price;
  };

  const totalWeight = allocations.reduce((sum, item) => sum + (parseFloat(item.weight) || 0), 0);
  const totalDirectAmount = allocations.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0);
  const effectiveCapital = allocationMode === 'amount' ? totalDirectAmount : initialAmount;
  const isBalanced = allocationMode === 'amount' ? totalDirectAmount > 0 : Math.abs(totalWeight - 100) < 0.05;

  const handleWeightChange = (symbol, newWeight) => {
    const val = Math.max(0, Math.min(100, parseFloat(newWeight) || 0));
    setAllocations(
      allocations.map((it) =>
        it.symbol === symbol
          ? { ...it, weight: val, amount: Math.round((val / 100.0) * initialAmount * 100) / 100 }
          : it
      )
    );
    setSaveSuccess('');
  };

  const handleAmountChange = (symbol, newAmount) => {
    const val = Math.max(0, parseFloat(newAmount) || 0);
    const updated = allocations.map((it) => (it.symbol === symbol ? { ...it, amount: val } : it));
    const newTotal = updated.reduce((s, it) => s + (parseFloat(it.amount) || 0), 0);
    const withWeights = updated.map((it) => ({
      ...it,
      weight: newTotal > 0 ? Math.round(((it.amount / newTotal) * 100) * 100) / 100 : 0
    }));
    setAllocations(withWeights);
    if (newTotal > 0) setInitialAmount(Math.round(newTotal * 100) / 100);
    setSaveSuccess('');
  };

  const handleInitialAmountChange = (newAmt) => {
    const amt = Math.max(100, parseFloat(newAmt) || 0);
    setInitialAmount(amt);
    setAllocations(
      allocations.map((it) => ({
        ...it,
        amount: Math.round(((it.weight || 0) / 100.0) * amt * 100) / 100
      }))
    );
  };

  const handleAutoNormalize = () => {
    if (totalWeight <= 0) {
      const equalW = Math.round((100.0 / allocations.length) * 10) / 10;
      const eq = allocations.map((it, idx) => ({
        ...it,
        weight: idx === 0 ? parseFloat((100 - equalW * (allocations.length - 1)).toFixed(1)) : equalW
      }));
      setAllocations(eq);
      return;
    }
    const factor = 100.0 / totalWeight;
    const normalized = allocations.map((it) => ({
      ...it,
      weight: parseFloat((it.weight * factor).toFixed(1))
    }));
    const sumNow = normalized.reduce((s, it) => s + it.weight, 0);
    const diff = 100.0 - sumNow;
    if (normalized.length > 0) {
      normalized[0].weight = parseFloat((normalized[0].weight + diff).toFixed(1));
    }
    setAllocations(
      normalized.map((it) => ({
        ...it,
        amount: Math.round((it.weight / 100.0) * initialAmount * 100) / 100
      }))
    );
  };

  const handleAddAsset = (symToAdd) => {
    const target = symToAdd || assetToAdd;
    if (!target) return;
    if (allocations.some((it) => it.symbol === target)) {
      setErrorMsg(`Asset ${target} is already in the portfolio.`);
      return;
    }
    setErrorMsg('');
    setAllocations([...allocations, { symbol: target, weight: 0, amount: 0 }]);
    setAssetToAdd('');
  };

  const handleRemoveAsset = (symbol) => {
    if (allocations.length <= 1) {
      setErrorMsg('Portfolio must hold at least one asset.');
      return;
    }
    setErrorMsg('');
    const remaining = allocations.filter((it) => it.symbol !== symbol);
    if (allocationMode === 'amount') {
      const newTotal = remaining.reduce((s, it) => s + (parseFloat(it.amount) || 0), 0);
      setAllocations(
        remaining.map((it) => ({
          ...it,
          weight: newTotal > 0 ? Math.round(((it.amount / newTotal) * 100) * 100) / 100 : 0
        }))
      );
      if (newTotal > 0) setInitialAmount(newTotal);
    } else {
      setAllocations(remaining);
    }
  };

  const handleRunSimulation = async () => {
    if (!isBalanced) {
      setErrorMsg(
        allocationMode === 'weight'
          ? `Total allocation must equal 100%. Currently ${totalWeight.toFixed(1)}%. Click 'Auto-Balance to 100%'.`
          : 'Total virtual investment amount must be greater than 0.'
      );
      return;
    }

    // Prepare exact weights summing to 100
    let finalItems;
    if (allocationMode === 'amount') {
      finalItems = allocations
        .filter((a) => a.amount > 0)
        .map((a) => ({
          symbol: a.symbol,
          weight_pct: Math.round(((a.amount / totalDirectAmount) * 100) * 100) / 100
        }));
      const sumW = finalItems.reduce((s, it) => s + it.weight_pct, 0);
      if (finalItems.length > 0 && Math.abs(sumW - 100) > 0.01) {
        finalItems[0].weight_pct = Math.round((finalItems[0].weight_pct + (100 - sumW)) * 100) / 100;
      }
    } else {
      finalItems = allocations
        .filter((a) => a.weight > 0)
        .map((a) => ({ symbol: a.symbol, weight_pct: a.weight }));
    }

    if (finalItems.length === 0) {
      setErrorMsg('Please allocate positive weight/amount to at least one asset.');
      return;
    }

    setIsSimulating(true);
    setErrorMsg('');
    try {
      const payload = {
        name: portfolioName,
        description: `Unified multi-asset simulation across ${finalItems.length} positions (${baseCurrency}).`,
        initial_amount: effectiveCapital,
        currency: baseCurrency,
        items: finalItems
      };

      const res = await api.createSimulation(payload);
      setSimulationResult(res);
      setSaveSuccess(`Saved '${res.name}' (${formatMoney(res.metrics.total_value, baseCurrency)}) to SQLite!`);
      if (onSavePortfolio) onSavePortfolio(res);
      setTimeout(() => setSaveSuccess(''), 5000);
    } catch (err) {
      console.error(err);
      setErrorMsg(err.message || 'Simulation execution failed.');
    } finally {
      setIsSimulating(false);
    }
  };

  const metrics = simulationResult?.metrics || {
    expected_cagr: 0,
    annualized_volatility: 0,
    sharpe_ratio: 0,
    max_drawdown: 0,
    var_95: 0,
    diversification_score: 0,
    risk_category: 'Balanced (Moderate Risk)',
    total_value: effectiveCapital,
    total_pnl_amount: 0,
    total_pnl_pct: 0
  };

  const ccySym = currencySymbol(baseCurrency);
  const simAllocRows = (simulationResult?.allocations && simulationResult.allocations.length > 0)
    ? simulationResult.allocations
    : allocations.map((it) => {
        const asset = assetMap[it.symbol] || {
          name: it.symbol,
          category: 'Asset',
          current_price: 1000,
          currency: 'INR',
          fx_rate_to_inr: 1,
          unit_label: 'Units',
          allow_fractional: true
        };
        const pBase = getPriceInBase(asset);
        const allocAmt = allocationMode === 'amount'
          ? (parseFloat(it.amount) || 0)
          : ((parseFloat(it.weight) || 0) / 100.0) * initialAmount;
        const allowFrac = asset.allow_fractional !== false;
        const rawU = allocAmt / Math.max(pBase, 1e-8);
        const wholeApplied = !allowFrac && allocAmt >= pBase;
        const unitsVal = wholeApplied ? Math.floor(rawU) : rawU;
        const cashRes = wholeApplied ? Math.max(0, allocAmt - unitsVal * pBase) : 0;
        return {
          symbol: it.symbol,
          name: asset.name,
          category: asset.category,
          weight_pct: it.weight,
          allocated_amount: allocAmt,
          native_price: asset.current_price,
          native_currency: asset.currency,
          unit_label: asset.unit_label,
          units: unitsVal,
          cash_residual: cashRes
        };
      });

  const livePortSummary = computeLivePortfolioSummary(
    simAllocRows,
    quotes,
    simulationResult?.currency || baseCurrency,
    fxRateUsdInr
  );
  const simTodayPos = livePortSummary.todayPnlAmount >= 0;

  return (
    <div className="space-y-6">
      <LiveStreamControls />

      {/* Simulator Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-navy-900 to-slate-900 border border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase font-bold tracking-wider text-emerald-400 font-mono">
              Unified Multi-Asset Engine
            </span>
            <RiskBadge level={metrics.risk_category} />
            <DataSourceBadge
              dataSource={simulationResult?.has_synthetic_data ? 'synthetic' : 'real'}
              provider="Live market feeds"
            />
          </div>
          <h2 className="text-xl font-bold text-slate-100 mt-1">Virtual Portfolio Simulator</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Combine Indian Stocks, US Stocks, Gold, Mutual Funds, Forex &amp; Crypto into one portfolio. Calculates exact units, FX conversion, and P&amp;L.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => onAskAI(`Analyze my multi-asset portfolio (${allocations.map((a) => `${a.symbol} ${a.weight}%`).join(', ')}). What are the diversification benefits and risks?`, { portfolio: simulationResult })}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 text-violet-200 text-xs font-medium border border-[#7C3AED]/40 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            <span>AI Risk Review</span>
          </button>

          <button
            onClick={handleRunSimulation}
            disabled={isSimulating}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-xs transition-colors shadow-lg shadow-emerald-500/20"
          >
            <Save className="w-4 h-4" />
            <span>{isSimulating ? 'Simulating...' : 'Simulate & Save'}</span>
          </button>
        </div>
      </div>

      {/* Saved Portfolios Quick Loader */}
      {savedSimulations && savedSimulations.length > 0 && (
        <div className="glass-card rounded-2xl p-4 border border-slate-800">
          <div className="flex items-center gap-2 mb-2.5">
            <FolderOpen className="w-4 h-4 text-cyan-400" />
            <span className="text-xs font-semibold text-slate-200">Saved Multi-Asset Portfolios ({savedSimulations.length})</span>
          </div>
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1 scrollbar-none">
            {savedSimulations.map((sim) => {
              const active = simulationResult?.id === sim.id;
              return (
                <div
                  key={sim.id}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs shrink-0 transition-all ${
                    active
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <button
                    onClick={() => {
                      loadPortfolioIntoEditor(sim);
                      if (onSelectPortfolio) onSelectPortfolio(sim);
                    }}
                    className="text-left"
                  >
                    <span className="font-semibold block">{sim.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {formatMoney(sim.initial_amount, sim.currency, 0)} • {sim.allocations?.length} assets • CAGR {sim.metrics?.expected_cagr}%
                    </span>
                  </button>
                  {savedSimulations.length > 1 && onDeletePortfolio && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeletePortfolio(sim.id);
                      }}
                      className="p-1 text-slate-500 hover:text-rose-400"
                      title="Delete saved portfolio"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {saveSuccess && (
        <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{saveSuccess}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Allocator (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="glass-card rounded-2xl p-5 border border-slate-800 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold uppercase text-slate-400 block mb-1">Portfolio Name</label>
                <input
                  type="text"
                  value={portfolioName}
                  onChange={(e) => setPortfolioName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-400 block mb-1">Base Currency</label>
                <select
                  value={baseCurrency}
                  onChange={(e) => setBaseCurrency(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex-1">
                <label className="text-[11px] font-semibold uppercase text-slate-400 block mb-1">
                  Virtual Investment Capital ({baseCurrency})
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="100"
                    step="1000"
                    disabled={allocationMode === 'amount'}
                    value={effectiveCapital}
                    onChange={(e) => handleInitialAmountChange(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono text-slate-100 disabled:opacity-60 focus:outline-none focus:border-emerald-500"
                  />
                  {allocationMode === 'weight' && (
                    <>
                      <button
                        onClick={() => handleInitialAmountChange(10000)}
                        className="px-2.5 py-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white text-[11px] font-mono shrink-0"
                      >
                        {ccySym}10k
                      </button>
                      <button
                        onClick={() => handleInitialAmountChange(100000)}
                        className="px-2.5 py-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white text-[11px] font-mono shrink-0"
                      >
                        {ccySym}100k
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Allocation Input Mode Toggle */}
              <div>
                <span className="text-[11px] font-semibold uppercase text-slate-400 block mb-1">Input Mode</span>
                <div className="inline-flex rounded-xl bg-slate-950 p-1 border border-slate-800">
                  <button
                    onClick={() => setAllocationMode('weight')}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                      allocationMode === 'weight' ? 'bg-emerald-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    % Weight
                  </button>
                  <button
                    onClick={() => setAllocationMode('amount')}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                      allocationMode === 'amount' ? 'bg-emerald-500 text-slate-950 font-semibold' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {ccySym} Amount
                  </button>
                </div>
              </div>
            </div>

            {/* Balance Status */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-950/80 border border-slate-800">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">
                  {allocationMode === 'weight' ? 'Total Allocation:' : 'Total Capital:'}
                </span>
                <span className={`text-sm font-bold font-mono ${isBalanced ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {allocationMode === 'weight'
                    ? `${totalWeight.toFixed(1)}% / 100.0%`
                    : `${formatMoney(totalDirectAmount, baseCurrency)} (100%)`}
                </span>
                {isBalanced ? (
                  <span className="text-[11px] text-emerald-400 bg-emerald-950/70 border border-emerald-800/60 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Valid
                  </span>
                ) : (
                  <span className="text-[11px] text-amber-400 bg-amber-950/70 border border-amber-800/60 px-2 py-0.5 rounded-full">
                    {totalWeight > 100 ? `Over by ${(totalWeight - 100).toFixed(1)}%` : `Remaining ${(100 - totalWeight).toFixed(1)}%`}
                  </span>
                )}
              </div>

              {allocationMode === 'weight' && !isBalanced && (
                <button
                  onClick={handleAutoNormalize}
                  className="text-xs text-cyan-400 hover:text-cyan-300 font-medium underline underline-offset-2"
                >
                  Auto-Balance to 100%
                </button>
              )}
            </div>
          </div>

          {/* Allocation Items List */}
          <div className="glass-card rounded-2xl p-5 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800/80 text-xs text-slate-400">
              <span>Multi-Asset Holdings ({allocations.length})</span>
              <span>Allocation, Units &amp; Simulated P&amp;L</span>
            </div>

            <div className="space-y-3">
              {allocations.map((item) => {
                const asset = assetMap[item.symbol] || {
                  name: item.symbol,
                  category: 'Asset',
                  current_price: 1000,
                  currency: 'INR',
                  fx_rate_to_inr: 1,
                  unit_label: 'Units',
                  price_label: 'Price',
                  risk_level: 'Moderate'
                };
                const priceBase = getPriceInBase(asset);
                const allocatedVal = allocationMode === 'amount'
                  ? (parseFloat(item.amount) || 0)
                  : ((parseFloat(item.weight) || 0) / 100.0) * initialAmount;
                const allowFrac = asset.allow_fractional !== false;
                const rawUnits = allocatedVal / Math.max(priceBase, 1e-8);
                const isWholeApplied = !allowFrac && allocatedVal >= priceBase;
                const units = isWholeApplied ? Math.floor(rawUnits) : rawUnits;
                const cashResidual = isWholeApplied ? Math.max(0, allocatedVal - units * priceBase) : 0;
                const simItem = simulationResult?.allocations?.find((a) => a.symbol === item.symbol);

                return (
                  <div
                    key={item.symbol}
                    className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 hover:border-slate-700 transition-colors space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-sm text-slate-100">{item.symbol}</span>
                        <span
                          className="text-[10px] font-mono px-2 py-0.5 rounded border"
                          style={{
                            borderColor: `${CATEGORY_COLORS[asset.category] || '#64748b'}50`,
                            color: CATEGORY_COLORS[asset.category] || '#cbd5e1',
                            backgroundColor: `${CATEGORY_COLORS[asset.category] || '#64748b'}15`
                          }}
                        >
                          {asset.category}
                        </span>
                        <RiskBadge level={asset.risk_level} />
                        <DataSourceBadge dataSource={asset.data_source} provider={asset.source_provider} compact />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <WatchlistStarButton symbol={item.symbol} />
                        <button
                          onClick={() => handleRemoveAsset(item.symbol)}
                          className="p-1 text-slate-500 hover:text-rose-400 transition-colors"
                          title="Remove asset"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {allocationMode === 'weight' ? (
                      <div className="flex items-center gap-4">
                        <input
                          type="range"
                          min="0"
                          max="100"
                          step="1"
                          value={item.weight}
                          onChange={(e) => handleWeightChange(item.symbol, e.target.value)}
                          className="flex-1 accent-emerald-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                        />
                        <div className="flex items-center gap-1 w-24 shrink-0">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            value={item.weight}
                            onChange={(e) => handleWeightChange(item.symbol, e.target.value)}
                            className="w-16 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs font-mono text-right text-slate-100 focus:outline-none focus:border-emerald-500"
                          />
                          <span className="text-xs text-slate-400 font-mono">%</span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-xs text-slate-400">
                          Weight: <strong className="font-mono text-slate-200">{item.weight}%</strong>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-mono text-slate-400">{ccySym}</span>
                          <input
                            type="number"
                            min="0"
                            step="500"
                            value={item.amount}
                            onChange={(e) => handleAmountChange(item.symbol, e.target.value)}
                            className="w-28 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-mono text-right text-slate-100 focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 pt-1 font-mono">
                      <div>
                        <span className="inline-flex items-center gap-1.5">
                          <span>{asset.price_label}:</span>
                          <LivePriceValue
                            symbol={item.symbol}
                            fallbackPrice={asset.current_price}
                            currency={asset.currency}
                            category={asset.category}
                            className="text-slate-200 font-semibold"
                          />
                        </span>
                        <LiveMetaRow symbol={item.symbol} category={asset.category} compact />
                      </div>
                      <span className="text-slate-200">
                        {formatMoney(allocatedVal, baseCurrency)} →{' '}
                        <strong className="text-cyan-300">
                          {isWholeApplied ? units : units.toFixed(4)} {asset.unit_label}
                        </strong>
                        {cashResidual > 0 && (
                          <span className="text-[10px] text-slate-400 ml-1">
                            (+{formatMoney(cashResidual, baseCurrency)} cash)
                          </span>
                        )}
                      </span>
                    </div>

                    {simItem && (
                      <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-slate-800/60">
                        <span className="text-slate-500">1Y Simulated Outcome:</span>
                        <span className={simItem.profit_loss_amount >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          Val: {formatMoney(simItem.simulated_current_value, baseCurrency)} ({simItem.profit_loss_amount >= 0 ? '+' : ''}
                          {formatMoney(simItem.profit_loss_amount, baseCurrency)} / {simItem.profit_loss_pct >= 0 ? '+' : ''}{simItem.profit_loss_pct}%)
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Grouped Add Asset Dropdown across all 6 Asset Classes */}
            <div className="pt-3 border-t border-slate-800/80 flex items-center gap-2">
              <select
                value={assetToAdd}
                onChange={(e) => setAssetToAdd(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
              >
                <option value="">Add asset from any of the 6 asset classes...</option>
                {CATEGORY_ORDER.map((cat) => {
                  const catAssets = (allAssets || []).filter(
                    (a) => a.category === cat && !allocations.some((it) => it.symbol === a.symbol)
                  );
                  if (catAssets.length === 0) return null;
                  return (
                    <optgroup key={cat} label={cat}>
                      {catAssets.map((a) => (
                        <option key={a.symbol} value={a.symbol}>
                          {a.symbol} — {a.name} ({formatNativeAssetPrice(a.current_price, a.currency)})
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>

              <button
                onClick={() => handleAddAsset()}
                disabled={!assetToAdd}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors border border-slate-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Simulation Preview & P&L (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="glass-card rounded-2xl p-5 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-mono uppercase tracking-wider text-slate-400 block">Simulation Analytics</span>
                <h3 className="text-base font-bold text-slate-100 mt-0.5">Value, P&amp;L &amp; Risk Profile</h3>
              </div>
              <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2 py-0.5 rounded">
                Div: {metrics.diversification_score}/100
              </span>
            </div>

            {/* Value & Profit/Loss Highlight */}
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono uppercase text-slate-500 block">Simulated Current Value</span>
                <span className="text-xl font-bold font-mono text-slate-100">
                  {formatMoney(metrics.total_value || effectiveCapital, simulationResult?.currency || baseCurrency)}
                </span>
              </div>
              <div className="text-right font-mono">
                <span className="text-[10px] uppercase text-slate-500 block">Simulated P&amp;L</span>
                <span className={`text-sm font-bold ${(metrics.total_pnl_amount || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {(metrics.total_pnl_amount || 0) >= 0 ? '+' : ''}
                  {formatMoney(metrics.total_pnl_amount || 0, simulationResult?.currency || baseCurrency)}
                  {' '}({(metrics.total_pnl_pct || 0) >= 0 ? '+' : ''}{metrics.total_pnl_pct || 0}%)
                </span>
              </div>
            </div>

            {/* 4 metric boxes */}
            <div className="grid grid-cols-2 gap-3 font-mono">
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                <span className="text-[10px] text-slate-500 uppercase block">Historical CAGR</span>
                <span className="text-lg font-bold text-emerald-400">{metrics.expected_cagr >= 0 ? '+' : ''}{metrics.expected_cagr}%</span>
                <span className="text-[10px] text-slate-500 block">Annual return</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                <span className="text-[10px] text-slate-500 uppercase block">Ann. Volatility</span>
                <span className="text-lg font-bold text-amber-400">{metrics.annualized_volatility}%</span>
                <span className="text-[10px] text-slate-500 block">Annual std dev</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                <span className="text-[10px] text-slate-500 uppercase block">Sharpe Ratio</span>
                <span className="text-lg font-bold text-cyan-400">{metrics.sharpe_ratio}</span>
                <span className="text-[10px] text-slate-500 block">Risk efficiency</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                <span className="text-[10px] text-slate-500 uppercase block">Max Drawdown</span>
                <span className="text-lg font-bold text-rose-400">{metrics.max_drawdown}%</span>
                <span className="text-[10px] text-slate-500 block">Peak-to-trough dip</span>
              </div>
            </div>

            {/* Asset Class Breakdown Pills */}
            {simulationResult?.category_breakdown && (
              <div>
                <span className="text-[11px] text-slate-400 uppercase font-mono flex items-center gap-1.5 mb-2">
                  <Layers className="w-3.5 h-3.5 text-emerald-400" />
                  Asset Class Exposure
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(simulationResult.category_breakdown).map(([cat, pct]) => (
                    <span
                      key={cat}
                      className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-slate-950/80 border border-slate-800 text-slate-200 flex items-center gap-1.5"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: CATEGORY_COLORS[cat] || '#8b5cf6' }}
                      />
                      {cat}: {Math.round(pct * 10) / 10}%
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Backtest mini chart */}
            <div>
              <span className="text-[11px] text-slate-400 uppercase font-mono block mb-1">
                1-Year Synthetic Backtest Curve ({simulationResult?.currency || baseCurrency})
              </span>
              <div className="h-44 w-full bg-slate-950/50 p-2 rounded-xl border border-slate-800">
                {simulationResult?.backtest_series && simulationResult.backtest_series.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%" debounce={120}>
                    <AreaChart data={simulationResult.backtest_series}>
                      <defs>
                        <linearGradient id="simBackGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="date" stroke="#475569" fontSize={9} tickLine={false} />
                      <YAxis stroke="#475569" fontSize={9} tickLine={false} domain={['auto', 'auto']} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px' }}
                        formatter={(val) => [formatMoney(val, simulationResult?.currency || baseCurrency), 'Portfolio']}
                      />
                      <Area type="monotone" dataKey="portfolio_value" stroke="#10b981" strokeWidth={2} fill="url(#simBackGrad)" />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-500">
                    Click &apos;Simulate &amp; Save&apos; to generate backtest series.
                  </div>
                )}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 leading-relaxed">
              <span className="font-semibold text-slate-200 block mb-1">Educational Assessment:</span>
              <p className="text-slate-400 text-[11px]">
                {simulationResult?.ai_interpretation || 'Simulate this allocation to inspect full educational risk & P&L breakdown.'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Live Holdings Table & Indicative Valuation */}
      <div
        data-testid="simulator-holdings-table"
        className="glass-card rounded-2xl p-5 border border-slate-800 space-y-4"
      >
        <div
          data-testid="simulator-indicative-card"
          className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800"
        >
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-100">Virtual Holdings — Live Quote &amp; Indicative Valuation</h3>
              <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35">
                Hypothetical simulation
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Prices may be delayed. For education only. No real orders or buy/sell actions exist on Assetra.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 font-mono">
            <div className="text-right">
              <span className="text-[10px] uppercase text-slate-400 block">Indicative current value</span>
              <span className="text-base font-bold text-slate-100">
                {formatMoney(livePortSummary.indicativeCurrentValue, simulationResult?.currency || baseCurrency)}
              </span>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase text-slate-400 block">Today&apos;s P&amp;L</span>
              <span className={`text-sm font-bold ${simTodayPos ? 'text-emerald-400' : 'text-rose-400'}`}>
                {simTodayPos ? '+' : ''}{formatMoney(livePortSummary.todayPnlAmount, simulationResult?.currency || baseCurrency)} ({simTodayPos ? '+' : ''}{livePortSummary.todayPnlPct.toFixed(2)}%)
              </span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px]">
                <th className="py-2.5 px-3">Holding</th>
                <th className="py-2.5 px-3 text-right">Weight</th>
                <th className="py-2.5 px-3 text-right">Units</th>
                <th className="py-2.5 px-3 text-right">Live Quote &amp; Freshness</th>
                <th className="py-2.5 px-3 text-right">Indicative current value</th>
                <th className="py-2.5 px-3 text-right">Today&apos;s P&amp;L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {simAllocRows.map((row) => {
                const h = livePortSummary.perHolding[row.symbol] || {
                  indicativeValue: row.allocated_amount,
                  todayPnl: 0,
                  todayPnlPct: 0
                };
                const hPos = (h.todayPnl || 0) >= 0;
                const displayCcy = simulationResult?.currency || baseCurrency;
                return (
                  <tr key={row.symbol} className="hover:bg-slate-900/50">
                    <td className="py-2.5 px-3">
                      <span className="font-bold text-slate-100 block">{row.symbol}</span>
                      <span className="text-[10px] text-slate-400 font-sans">{row.name}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-300">{row.weight_pct}%</td>
                    <td className="py-2.5 px-3 text-right text-cyan-300">
                      {Number(row.units).toFixed(4)} <span className="text-[10px] text-slate-500">{row.unit_label}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex flex-col items-end">
                        <LivePriceValue
                          symbol={row.symbol}
                          fallbackPrice={row.native_price}
                          currency={row.native_currency}
                          category={row.category}
                          className="text-slate-100 font-semibold"
                        />
                        <LiveMetaRow symbol={row.symbol} category={row.category} compact />
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-slate-100">
                      {formatMoney(h.indicativeValue, displayCcy)}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-semibold ${hPos ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {hPos ? '+' : ''}{formatMoney(h.todayPnl, displayCcy)} ({hPos ? '+' : ''}{Number(h.todayPnlPct).toFixed(2)}%)
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
