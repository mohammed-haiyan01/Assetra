import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  ShieldAlert,
  Sparkles,
  Sliders,
  Trash2,
  Save,
  FolderOpen,
  RefreshCw,
  ArrowRightLeft,
  Plus,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Clock,
  Check,
  Loader2,
  Layers
} from 'lucide-react';
import {
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer
} from 'recharts';
import AssetDetailModal from '../components/AssetDetailModal';
import RiskBadge from '../components/RiskBadge';
import DataSourceBadge from '../components/DataSourceBadge';
import { HowToReadPanel, InfoTooltip, StatusChip } from '../components/HelpUI';
import {
  getStatusChip,
  METRIC_EXPLANATIONS,
  PAGE_GUIDES,
  PLAN_RISK_OPTIONS,
  PLAN_THINKING_MAX_WAIT_MS,
  PLAN_THINKING_MIN_DISPLAY_MS,
  PLAN_THINKING_STAGES
} from '../config/uiExplanations';
import { useLiveQuotes } from '../context/LiveQuotesContext';
import { api } from '../services/api';
import { CATEGORY_COLORS, formatMoney } from '../utils/formatters';

function formatRupeeInput(raw) {
  const cleaned = String(raw ?? '').replace(/[^\d]/g, '');
  if (!cleaned) return '';
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return '';
  return num.toLocaleString('en-IN');
}

function parseRupeeInput(raw) {
  const cleaned = String(raw ?? '').replace(/[^\d.]/g, '').trim();
  if (!cleaned) return NaN;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

function shortReasonSummary(holding) {
  return `${holding.role} • Vol ${holding.volatility_1y}% • DD ${holding.max_drawdown}% • ${holding.days_available}d real`;
}

function toFriendlyPlanError(rawMessage) {
  const msg = String(rawMessage || '').trim();
  if (!msg) {
    return 'We could not build your plan right now. Please check your connection and try again.';
  }
  const lower = msg.toLowerCase();
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('abort')) {
    return 'Taking longer than expected or connection interrupted. Please click Retry to run the planner again.';
  }
  if (lower.includes('traceback') || lower.includes('exception') || lower.includes('syntaxerror')) {
    return 'Something unexpected happened while assembling the plan. Please try again.';
  }
  return msg;
}

function PlanSkeletonPlaceholder() {
  return (
    <div
      data-testid="plan-skeleton-loader"
      className="space-y-3 rounded-2xl border border-slate-800/80 bg-[#0B1914]/60 p-4"
      aria-hidden="true"
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-28 rounded-xl bg-slate-900/75 border border-slate-800/70 animate-pulse motion-reduce:animate-none" />
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {[1, 2].map((i) => (
          <div key={i} className="h-24 rounded-xl bg-slate-900/75 border border-slate-800/70 animate-pulse motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}

export default function PersonalizedPlanView({
  allAssets = [],
  onOpenInSimulator,
  onAskAI
}) {
  const { registerScreenSymbols } = useLiveQuotes();

  const [amountText, setAmountText] = useState('20,000');
  const [riskLevel, setRiskLevel] = useState('Moderate');
  const [yearsText, setYearsText] = useState('3');
  const [planName, setPlanName] = useState('My Moderate 3Y Plan');

  const [originalPlan, setOriginalPlan] = useState(null);
  const [editedPlan, setEditedPlan] = useState(null);
  const [savedPlans, setSavedPlans] = useState([]);

  const [generating, setGenerating] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [resultKey, setResultKey] = useState(0);

  const [thinkingVisible, setThinkingVisible] = useState(false);
  const [completedStages, setCompletedStages] = useState({});
  const [displayedCount, setDisplayedCount] = useState(0);
  const [announcement, setAnnouncement] = useState('');

  const [selectedAssetDetail, setSelectedAssetDetail] = useState(null);
  const [addSymbol, setAddSymbol] = useState('');
  const [addWeight, setAddWeight] = useState(10);
  const [swapSelection, setSwapSelection] = useState({});

  const abortRef = useRef(null);
  const timersRef = useRef([]);

  const clearThinkingTimers = () => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  };

  useEffect(() => () => clearThinkingTimers(), []);

  const parsedAmount = useMemo(() => parseRupeeInput(amountText), [amountText]);
  const parsedYears = useMemo(() => {
    const trimmed = String(yearsText ?? '').trim();
    if (!trimmed) return NaN;
    return Number(trimmed);
  }, [yearsText]);

  const amountError = useMemo(() => {
    if (!String(amountText ?? '').trim() || Number.isNaN(parsedAmount)) {
      return 'Please enter an investment amount of at least ₹1,000.';
    }
    if (parsedAmount < 1000) {
      return 'Minimum virtual amount is ₹1,000 so the planner can diversify across assets.';
    }
    return '';
  }, [amountText, parsedAmount]);

  const yearsError = useMemo(() => {
    if (Number.isNaN(parsedYears) || !Number.isInteger(parsedYears) || parsedYears < 1 || parsedYears > 10) {
      return 'Choose a whole number between 1 and 10 years.';
    }
    return '';
  }, [parsedYears]);

  const isFormValid = !amountError && !yearsError;
  const activePlan = editedPlan || originalPlan;

  const loadSavedPlans = async () => {
    try {
      const list = await api.getSavedPlans();
      setSavedPlans(list || []);
    } catch {
      // ignore initial list failure cleanly
    }
  };

  useEffect(() => {
    loadSavedPlans();
  }, []);

  useEffect(() => {
    const syms = (activePlan?.holdings || []).map((h) => h.symbol);
    if (selectedAssetDetail?.symbol) syms.push(selectedAssetDetail.symbol);
    if (syms.length > 0) registerScreenSymbols(syms);
  }, [activePlan, selectedAssetDetail?.symbol, registerScreenSymbols]);

  const handleGenerate = async (e) => {
    if (e) e.preventDefault();
    if (!isFormValid || generating) return;

    clearThinkingTimers();
    setErrorMsg('');
    setStatusMsg('');
    setGenerating(true);
    setThinkingVisible(true);
    setCompletedStages({});
    setDisplayedCount(0);
    setOriginalPlan(null);
    setEditedPlan(null);
    setAnnouncement(`Step 1 of ${PLAN_THINKING_STAGES.length}: ${PLAN_THINKING_STAGES[0].label}`);

    const amtNum = parsedAmount;
    const yrsNum = parsedYears;
    const controller = new AbortController();
    abortRef.current = controller;

    let timedOut = false;
    const maxTimeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, PLAN_THINKING_MAX_WAIT_MS);
    timersRef.current.push(maxTimeoutId);

    const startMs = performance.now();
    const receivedMap = {};
    let receivedComplete = null;
    let shownCount = 0;

    const tryAdvanceStep = () => {
      while (shownCount < PLAN_THINKING_STAGES.length) {
        const nextStage = PLAN_THINKING_STAGES[shownCount];
        if (!receivedMap[nextStage.id]) break;

        const targetUnlockMs =
          (PLAN_THINKING_MIN_DISPLAY_MS / PLAN_THINKING_STAGES.length) * (shownCount + 0.75);
        const elapsed = performance.now() - startMs;
        if (elapsed < targetUnlockMs) {
          const waitId = setTimeout(tryAdvanceStep, Math.max(20, targetUnlockMs - elapsed));
          timersRef.current.push(waitId);
          return;
        }

        shownCount += 1;
        setDisplayedCount(shownCount);
        if (shownCount < PLAN_THINKING_STAGES.length) {
          setAnnouncement(
            `Step ${shownCount + 1} of ${PLAN_THINKING_STAGES.length}: ${PLAN_THINKING_STAGES[shownCount].label}`
          );
        } else {
          setAnnouncement('All planning stages completed. Preparing your personalized plan.');
        }
      }

      if (shownCount >= PLAN_THINKING_STAGES.length && receivedComplete?.plan) {
        const elapsedTotal = performance.now() - startMs;
        const remaining = Math.max(0, PLAN_THINKING_MIN_DISPLAY_MS - elapsedTotal);
        const revealId = setTimeout(() => {
          clearThinkingTimers();
          setOriginalPlan(receivedComplete.plan);
          setEditedPlan(null);
          setPlanName(`${riskLevel} ${yrsNum}Y Educational Plan`);
          setResultKey((k) => k + 1);
          setThinkingVisible(false);
          setGenerating(false);
        }, remaining);
        timersRef.current.push(revealId);
      }
    };

    try {
      const completed = await api.streamGeneratePlan(
        {
          amount_inr: amtNum,
          risk_level: riskLevel,
          years: yrsNum,
          seed: 42
        },
        {
          signal: controller.signal,
          onEvent: ({ type, data }) => {
            if (type === 'stage' && data?.stage) {
              receivedMap[data.stage] = data;
              setCompletedStages((prev) => ({ ...prev, [data.stage]: data }));
              tryAdvanceStep();
            } else if (type === 'complete' && data?.plan) {
              receivedComplete = data;
              (data.stage_timings || []).forEach((st) => {
                if (st?.stage && !receivedMap[st.stage]) {
                  receivedMap[st.stage] = st;
                  setCompletedStages((prev) => ({ ...prev, [st.stage]: st }));
                }
              });
              tryAdvanceStep();
            }
          }
        }
      );

      if (!receivedComplete && completed?.plan) {
        receivedComplete = completed;
        tryAdvanceStep();
      }
      if (!receivedComplete?.plan) {
        throw new Error('The planner stream ended before finishing your plan.');
      }
    } catch (err) {
      clearThinkingTimers();
      setThinkingVisible(false);
      setGenerating(false);
      if (timedOut) {
        setErrorMsg(
          'Plan generation took longer than 8 seconds. Please click Retry to run the planner again.'
        );
      } else {
        setErrorMsg(toFriendlyPlanError(err?.message));
      }
    }
  };

  const runRecalculate = async (action, extra = {}) => {
    if (!activePlan) return;
    setRecalculating(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await api.recalculatePlan({
        amount_inr: activePlan.inputs.amount_inr,
        risk_level: activePlan.inputs.risk_level,
        years: activePlan.inputs.years,
        items: activePlan.holdings.map((h) => ({
          symbol: h.symbol,
          weight_pct: h.weight_pct
        })),
        action,
        seed: activePlan.inputs.seed || 42,
        ...extra
      });
      setEditedPlan(res.plan);
    } catch (err) {
      setErrorMsg(toFriendlyPlanError(err?.message));
    } finally {
      setRecalculating(false);
    }
  };

  const handleOpenAssetModal = async (symbol) => {
    try {
      const detail = await api.getAssetDetail(symbol);
      setSelectedAssetDetail(detail);
    } catch {
      setErrorMsg(`Could not load detailed metrics for ${symbol}. Please try again.`);
    }
  };

  const handleSavePlan = async () => {
    if (!originalPlan) return;
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const saved = await api.savePlan({
        name: planName.trim() || `${riskLevel} ${parsedYears}Y Plan`,
        amount_inr: originalPlan.inputs.amount_inr,
        risk_level: originalPlan.inputs.risk_level,
        years: originalPlan.inputs.years,
        original_plan: originalPlan,
        edited_plan: editedPlan
      });
      setSavedPlans((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
      setStatusMsg(`Saved plan '${saved.name}' to SQLite.`);
    } catch (err) {
      setErrorMsg(toFriendlyPlanError(err?.message));
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSavedPlan = (saved) => {
    clearThinkingTimers();
    setThinkingVisible(false);
    setGenerating(false);
    setErrorMsg('');
    setStatusMsg(`Loaded saved plan '${saved.name}'.`);
    setPlanName(saved.name);
    setAmountText(formatRupeeInput(saved.amount_inr));
    setRiskLevel(saved.risk_level);
    setYearsText(String(saved.years));
    setOriginalPlan(saved.original_plan);
    setEditedPlan(saved.edited_plan || null);
    setResultKey((k) => k + 1);
  };

  const handleDeleteSavedPlan = async (id) => {
    try {
      await api.deleteSavedPlan(id);
      setSavedPlans((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setErrorMsg(toFriendlyPlanError(err?.message));
    }
  };

  const currentSymbols = new Set((activePlan?.holdings || []).map((h) => h.symbol));
  const realAssetsPool = (allAssets || []).filter((a) => (a.data_source || '').toLowerCase() === 'real');
  const addableAssets = realAssetsPool.filter((a) => !currentSymbols.has(a.symbol));

  const donutData = Object.entries(activePlan?.category_breakdown || {}).map(([name, value]) => ({
    name,
    value: Math.round(value * 10) / 10
  }));

  const riskDelta =
    originalPlan && editedPlan
      ? editedPlan.metrics.risk_score - originalPlan.metrics.risk_score
      : 0;

  return (
    <div className="space-y-2.5 max-w-[1280px] mx-auto">
      {/* Compact Header + Disclaimer + Inline Guide Toggle */}
      <div className="px-4 py-2 rounded-2xl bg-gradient-to-r from-emerald-950/50 via-[#0B1914] to-[#7C3AED]/15 border border-emerald-500/25 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Compass className="w-5 h-5 text-emerald-400 shrink-0" />
            <h2 className="text-2xl sm:text-[26px] font-bold text-slate-100 leading-tight">
              Personalized Educational Plan
            </h2>
          </div>

          <HowToReadPanel guide={PAGE_GUIDES.plan} />
        </div>

        <div
          data-testid="plan-disclaimer"
          className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-1.5 leading-snug"
        >
          <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>
            Educational illustration only. Assetra is not a SEBI-registered investment adviser and this is not personalised investment advice.
          </span>
        </div>
      </div>

      {/* Top Row: Compact Form + Summary Strip (or Thinking Panel / Rule Overview) Side-by-Side on Wide Screens */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
        {/* Input Form */}
        <form
          onSubmit={handleGenerate}
          data-testid="plan-input-form"
          className={`${activePlan || thinkingVisible ? 'md:col-span-6' : 'md:col-span-8'} glass-card rounded-2xl p-4 border border-emerald-900/50 flex flex-col justify-between gap-2.5`}
          noValidate
        >
          {/* Amount + Horizon Compact Row */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
            <div className="sm:col-span-7 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="plan-amount-input"
                  className="text-xs font-semibold uppercase tracking-wider text-slate-300"
                >
                  1. Amount (min ₹1,000)
                </label>
                <div className="flex items-center gap-1">
                  {[1000, 10000, 20000, 50000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountText(preset.toLocaleString('en-IN'))}
                      className={`px-1.5 py-0.5 rounded border text-xs font-mono transition-colors ${
                        parsedAmount === preset
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                          : 'bg-slate-900/80 hover:bg-slate-800 border-slate-800 text-slate-300'
                      }`}
                    >
                      {preset >= 1000 ? `₹${preset / 1000}k` : `₹${preset}`}
                    </button>
                  ))}
                </div>
              </div>
              <div
                className={`flex items-center rounded-xl bg-[#07110D] border px-3 py-1 transition-colors ${
                  amountError
                    ? 'border-rose-500/70 focus-within:border-rose-400'
                    : 'border-emerald-900/70 focus-within:border-emerald-400'
                }`}
              >
                <span className="text-[22px] font-mono font-bold text-emerald-400 mr-1.5 select-none leading-none">
                  ₹
                </span>
                <input
                  id="plan-amount-input"
                  type="text"
                  inputMode="numeric"
                  data-testid="plan-amount-input"
                  value={amountText}
                  onChange={(e) => {
                    const val = e.target.value;
                    const formatted = formatRupeeInput(val);
                    setAmountText(formatted || val.replace(/[^\d]/g, ''));
                  }}
                  aria-invalid={Boolean(amountError)}
                  placeholder="20,000"
                  className="w-full bg-transparent text-[22px] font-mono font-bold text-slate-100 placeholder:text-slate-600 focus:outline-none leading-tight"
                />
              </div>

              {amountError && (
                <p
                  data-testid="plan-amount-error"
                  role="alert"
                  className="text-xs text-rose-300 flex items-center gap-1"
                >
                  <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>{amountError}</span>
                </p>
              )}
            </div>

            <div className="sm:col-span-5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="plan-years-slider"
                  className="text-xs font-semibold uppercase tracking-wider text-slate-300"
                >
                  2. Horizon
                </label>
                <div className="flex items-center gap-1.5">
                  <span
                    data-testid="plan-years-display"
                    className="px-2 py-0.5 rounded-full text-xs font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 whitespace-nowrap"
                  >
                    {Number.isFinite(parsedYears) ? `${parsedYears} ${parsedYears === 1 ? 'Year' : 'Years'}` : '--'}
                  </span>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    aria-label="Years numeric input"
                    data-testid="plan-years-input"
                    value={yearsText}
                    onChange={(e) => setYearsText(e.target.value)}
                    className="w-11 bg-[#07110D] border border-slate-800 rounded-lg px-1 py-0.5 text-xs font-mono text-center text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="px-3 py-1.5 rounded-xl bg-[#07110D] border border-emerald-900/60 space-y-0.5">
                <input
                  id="plan-years-slider"
                  type="range"
                  min="1"
                  max="10"
                  step="1"
                  data-testid="plan-years-slider"
                  value={Number.isFinite(parsedYears) ? Math.min(10, Math.max(1, parsedYears)) : 3}
                  onChange={(e) => setYearsText(e.target.value)}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
                <div className="flex justify-between text-xs font-mono text-slate-400 leading-none">
                  <span>1Y</span>
                  <span>5Y</span>
                  <span>10Y</span>
                </div>
              </div>

              {yearsError && (
                <p
                  data-testid="plan-years-error"
                  role="alert"
                  className="text-xs text-rose-300 flex items-center gap-1"
                >
                  <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>{yearsError}</span>
                </p>
              )}
            </div>
          </div>

          {/* 3. Selectable Risk Cards + Inline Submit */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-stretch">
            <div className="sm:col-span-9 grid grid-cols-1 sm:grid-cols-3 gap-2">
              {PLAN_RISK_OPTIONS.map((opt) => {
                const selected = riskLevel === opt.level;
                const borderClass = selected
                  ? opt.accent === 'violet'
                    ? 'border-[#7C3AED] bg-[#7C3AED]/12'
                    : opt.accent === 'cyan'
                    ? 'border-cyan-400 bg-cyan-500/12'
                    : 'border-emerald-400 bg-emerald-500/12'
                  : 'border-slate-800 bg-[#07110D]/80 hover:border-slate-700';

                return (
                  <button
                    key={opt.level}
                    type="button"
                    data-testid={`plan-risk-${opt.level.toLowerCase()}`}
                    aria-pressed={selected}
                    onClick={() => setRiskLevel(opt.level)}
                    className={`text-left px-2.5 py-2 rounded-xl border transition-colors motion-reduce:transition-none ${borderClass}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[13px] font-bold text-slate-100">{opt.level}</span>
                      <span className="text-xs font-mono text-emerald-300">
                        {opt.badge.split(' ')[0]}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300/90 mt-0.5 leading-snug truncate" title={opt.description}>
                      {opt.description}
                    </p>
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={!isFormValid || generating}
              data-testid="plan-generate-btn"
              className="sm:col-span-3 py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-[#7C3AED] hover:from-emerald-400 hover:to-violet-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-sm transition-all motion-reduce:transition-none flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{generating ? 'Building...' : 'Generate Plan'}</span>
            </button>
          </div>
        </form>

        {/* Right Side of Top Row: Summary Strip (when active), Compact Thinking Stage (when building), or Rule Explainer (initial) */}
        {thinkingVisible ? (
          <div
            data-testid="plan-thinking-panel"
            className="md:col-span-6 glass-card rounded-2xl p-4 border border-[#7C3AED]/45 bg-gradient-to-br from-[#7C3AED]/10 via-[#0B1914] to-emerald-950/25 flex flex-col justify-between gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-[#7C3AED]/20 border border-[#7C3AED]/40 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-violet-300 animate-pulse motion-reduce:animate-none" />
                </span>
                <div>
                  <h3 className="text-base font-semibold text-slate-100 leading-tight">
                    Building Your Plan
                  </h3>
                  <p className="text-xs text-slate-400">Real-time rule &amp; simulation pipeline</p>
                </div>
              </div>
              <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-slate-950/80 border border-slate-800 text-violet-300">
                {displayedCount} / {PLAN_THINKING_STAGES.length}
              </span>
            </div>

            <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {PLAN_THINKING_STAGES.map((stage, idx) => {
                const isDone = idx < displayedCount;
                const isActive = idx === displayedCount;
                const stageMeta = completedStages[stage.id];

                return (
                  <li
                    key={stage.id}
                    data-testid={`thinking-stage-${stage.id}`}
                    data-status={isDone ? 'done' : isActive ? 'active' : 'pending'}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition-colors motion-reduce:transition-none ${
                      isDone
                        ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
                        : isActive
                        ? 'bg-[#7C3AED]/15 border-[#7C3AED]/45 text-violet-100'
                        : 'bg-slate-950/50 border-slate-800/70 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isDone ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : isActive ? (
                        <Loader2 className="w-3.5 h-3.5 text-violet-300 shrink-0 animate-spin motion-reduce:animate-none" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                      )}
                      <span className="font-medium truncate">{stage.label}</span>
                    </div>
                    {isDone && stageMeta?.elapsed_ms !== undefined && (
                      <span className="text-xs font-mono text-emerald-400 shrink-0">
                        {Math.round(stageMeta.elapsed_ms)}ms
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        ) : activePlan ? (
          <div
            data-testid="plan-summary-strip"
            className="md:col-span-6 glass-card rounded-2xl p-3.5 sm:p-4 border border-emerald-500/25 flex flex-col justify-between gap-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="px-2.5 py-1 rounded-lg bg-[#07110D] border border-slate-800 flex items-baseline gap-1.5">
                  <span className="text-xs font-mono text-slate-400">Amount</span>
                  <span className="text-[22px] font-mono font-bold text-emerald-400 leading-none">
                    {formatMoney(activePlan.inputs.amount_inr, 'INR', 0)}
                  </span>
                </div>
                <div className="px-2.5 py-1 rounded-lg bg-[#07110D] border border-slate-800 flex items-baseline gap-1.5">
                  <span className="text-xs font-mono text-slate-400">Risk</span>
                  <span className="text-sm font-bold text-slate-100 leading-none">
                    {activePlan.inputs.risk_level}
                  </span>
                </div>
                <div className="px-2.5 py-1 rounded-lg bg-[#07110D] border border-slate-800 flex items-baseline gap-1.5">
                  <span className="text-xs font-mono text-slate-400">Horizon</span>
                  <span className="text-sm font-mono font-bold text-cyan-300 leading-none whitespace-nowrap">
                    {activePlan.inputs.years} {activePlan.inputs.years === 1 ? 'Yr' : 'Yrs'}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <RiskBadge level={activePlan.metrics.risk_category} />
                <DataSourceBadge dataSource="real" provider="5Y Real" />
              </div>
            </div>

            <p className="text-xs sm:text-[13px] text-slate-300 leading-snug line-clamp-2" title={activePlan.rule_explanation}>
              {activePlan.rule_explanation}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  data-testid="plan-save-name-input"
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  placeholder="Plan name..."
                  className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs text-slate-100 focus:outline-none focus:border-emerald-500 w-32 sm:w-36"
                />
                <button
                  type="button"
                  data-testid="plan-save-btn"
                  disabled={saving}
                  onClick={handleSavePlan}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 text-xs font-semibold"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving' : 'Save'}</span>
                </button>
                {editedPlan && (
                  <button
                    type="button"
                    onClick={() => setEditedPlan(null)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {onAskAI && (
                  <button
                    type="button"
                    onClick={() =>
                      onAskAI(
                        `Explain why this ${activePlan.inputs.risk_level} risk ${activePlan.inputs.years}-year educational plan has a risk score of ${activePlan.metrics.risk_score}/100 and ${activePlan.metrics.annualized_volatility}% annualized volatility.`,
                        {
                          portfolio: {
                            name: planName,
                            metrics: activePlan.metrics,
                            allocations: activePlan.holdings
                          }
                        }
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#7C3AED]/15 hover:bg-[#7C3AED]/25 text-violet-200 border border-[#7C3AED]/40 text-xs font-medium"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                    <span>AI</span>
                  </button>
                )}
                {onOpenInSimulator && (
                  <button
                    type="button"
                    data-testid="plan-open-simulator-btn"
                    onClick={() =>
                      onOpenInSimulator({
                        name: planName || `${activePlan.inputs.risk_level} ${activePlan.inputs.years}Y Plan`,
                        amount_inr: activePlan.inputs.amount_inr,
                        items: activePlan.holdings.map((h) => ({
                          symbol: h.symbol,
                          weight_pct: h.weight_pct
                        }))
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>Open in Simulator</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="md:col-span-4 glass-card rounded-2xl p-4 border border-slate-800 flex flex-col justify-between gap-2.5">
            <div className="flex items-center gap-2 text-emerald-400">
              <Layers className="w-4 h-4 shrink-0" />
              <h3 className="text-base font-semibold text-slate-100">How Your Plan Is Built</h3>
            </div>
            <ul className="space-y-1.5 text-[13px] text-slate-300 leading-snug">
              <li>• Matches target asset-class rules to your risk &amp; horizon.</li>
              <li>• Picks non-synthetic assets on 5Y risk &amp; correlation (35% cap).</li>
              <li>• Computes whole-share units, leftover cash &amp; bootstrap range.</li>
            </ul>
            <p className="text-xs text-slate-400">
              Click <strong>Generate Plan</strong> to trace each stage live.
            </p>
          </div>
        )}
      </div>

      {/* Screen-reader live announcement for thinking stages */}
      <div className="sr-only" aria-live="polite" data-testid="plan-thinking-live-region">
        {announcement}
      </div>

      {/* Skeleton Placeholder during Thinking Stage */}
      {thinkingVisible && <PlanSkeletonPlaceholder />}

      {/* Friendly Error Card with Retry */}
      {errorMsg && (
        <div
          data-testid="plan-error-panel"
          className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-[13px] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            data-testid="plan-retry-btn"
            onClick={() => handleGenerate()}
            disabled={!isFormValid || generating}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-100 text-xs font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Plan Result Section */}
      {activePlan && !thinkingVisible && (
        <div
          key={resultKey}
          data-testid="plan-result-section"
          className="space-y-3 plan-fade-in motion-reduce:animate-none"
        >
          {/* Compact Row: Donut + Risk Meter + Outcome Range */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-stretch">
            {/* 1. Compact Allocation Donut */}
            <div
              data-testid="plan-donut-card"
              className="glass-card rounded-2xl p-3.5 sm:p-4 border border-slate-800 flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-100 leading-tight">Allocation Mix</h3>
                <span className="text-xs font-mono text-emerald-300 bg-emerald-950/70 px-2 py-0.5 rounded border border-emerald-800/60">
                  100%
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <div className="h-20 w-20 shrink-0">
                  <ResponsiveContainer width="100%" height="100%" debounce={120}>
                    <PieChart>
                      <Pie
                        data={donutData}
                        cx="50%"
                        cy="50%"
                        innerRadius={22}
                        outerRadius={36}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {donutData.map((entry, idx) => (
                          <Cell key={`cell-${idx}`} fill={CATEGORY_COLORS[entry.name] || '#8b5cf6'} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }}
                        formatter={(val) => [`${val}%`, 'Weight']}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="flex-1 min-w-0 space-y-0.5">
                  {donutData.map((c) => (
                    <div key={c.name} className="flex items-center justify-between text-xs gap-1 leading-tight">
                      <span className="flex items-center gap-1.5 text-slate-300 truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: CATEGORY_COLORS[c.name] || '#8b5cf6' }}
                        />
                        <span className="truncate">{c.name}</span>
                      </span>
                      <span className="font-mono font-semibold text-slate-100 shrink-0">{c.value}%</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 2. Compact Risk Meter */}
            <div
              data-testid="plan-risk-meter"
              className="glass-card rounded-2xl p-3.5 sm:p-4 border border-slate-800 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-mono uppercase text-slate-400 inline-flex items-center gap-1">
                    <span>Risk</span>
                    <InfoTooltip
                      definition={METRIC_EXPLANATIONS.plan_risk_score.definition}
                      hint={METRIC_EXPLANATIONS.plan_risk_score.hint}
                      testId="plan-tooltip-risk-score"
                    />
                  </span>
                  <span data-testid="plan-risk-score" className="text-[22px] font-bold font-mono text-slate-100 leading-none">
                    {activePlan.metrics.risk_score}
                  </span>
                  <span className="text-xs font-mono text-slate-400">/100</span>
                </div>
                <StatusChip {...(() => {
                  const c = getStatusChip('risk_score', activePlan.metrics.risk_score);
                  return { status: c.label, tone: c.tone, rule: c.rule };
                })()} />
              </div>

              <div className="relative h-2 w-full rounded-full overflow-hidden bg-gradient-to-r from-emerald-500 via-amber-400 to-rose-500">
                <div
                  className="absolute top-0 bottom-0 w-1.5 bg-white shadow-md rounded-full"
                  style={{ left: `calc(${Math.min(97, Math.max(3, activePlan.metrics.risk_score))}% - 3px)` }}
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-xs font-mono">
                <div className="px-2 py-1 rounded-lg bg-[#07110D] border border-slate-800 flex items-center justify-between gap-1">
                  <span className="text-slate-400">Vol</span>
                  <span className="font-bold text-amber-400">{activePlan.metrics.annualized_volatility}%</span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#07110D] border border-slate-800 flex items-center justify-between gap-1">
                  <span className="text-slate-400">Dip</span>
                  <span className="font-bold text-rose-400">{activePlan.metrics.worst_drawdown}%</span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#07110D] border border-slate-800 flex items-center justify-between gap-1">
                  <span className="text-slate-400">Sharpe</span>
                  <span className="font-bold text-cyan-400">{activePlan.metrics.sharpe_ratio}</span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#07110D] border border-slate-800 flex items-center justify-between gap-1">
                  <span className="text-slate-400">Cash</span>
                  <span className="font-bold text-slate-200">{formatMoney(activePlan.total_cash_residual_inr, 'INR', 0)}</span>
                </div>
              </div>
            </div>

            {/* 3. Compact Outcome Range */}
            <div
              data-testid="plan-outcome-range"
              className="glass-card rounded-2xl p-3.5 sm:p-4 border border-slate-800 flex flex-col justify-between gap-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <h3 className="text-base font-semibold text-slate-100 flex items-center gap-1 leading-tight">
                  <span>{activePlan.outcome_range.years}Y Outcome</span>
                  <InfoTooltip
                    definition={METRIC_EXPLANATIONS.outcome_range.definition}
                    hint={METRIC_EXPLANATIONS.outcome_range.hint}
                    testId="plan-tooltip-outcome"
                  />
                </h3>
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  hypothetical, not guaranteed
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 font-mono text-center">
                <div className="p-1.5 rounded-lg bg-slate-950/80 border border-rose-500/25">
                  <span className="text-xs text-rose-300 block">Poor Case</span>
                  <span className="text-sm font-bold text-rose-300 block">
                    {formatMoney(activePlan.outcome_range.p10, 'INR', 0)}
                  </span>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-950/80 border border-emerald-500/35">
                  <span className="text-xs text-emerald-300 block">Typical Case</span>
                  <span className="text-sm font-bold text-emerald-300 block">
                    {formatMoney(activePlan.outcome_range.p50, 'INR', 0)}
                  </span>
                </div>
                <div className="p-1.5 rounded-lg bg-slate-950/80 border border-cyan-500/25">
                  <span className="text-xs text-cyan-300 block">Good Case</span>
                  <span className="text-sm font-bold text-cyan-300 block">
                    {formatMoney(activePlan.outcome_range.p90, 'INR', 0)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs font-mono px-2.5 py-1 rounded-lg bg-[#07110D] border border-slate-800 text-slate-300">
                <span>Chance of loss (&lt; ₹{Number(activePlan.inputs.amount_inr).toLocaleString('en-IN')}):</span>
                <span className="font-bold text-amber-300">{activePlan.outcome_range.chance_of_loss_pct}%</span>
              </div>
            </div>
          </div>

          {/* 2-Column Responsive Asset Cards Grid (1 col < 768px, 2 cols >= 768px) */}
          <div className="glass-card rounded-2xl p-4 border border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-100">
                Recommended Asset Basket ({activePlan.holdings.length} Holdings)
              </h3>
              <span className="text-[13px] text-slate-400">
                Click any symbol for 5Y chart &amp; live feed. Remove, swap, or add below.
              </span>
            </div>

            <div data-testid="plan-holdings-list" className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activePlan.holdings.map((h) => (
                <div
                  key={h.symbol}
                  data-testid={`plan-row-${h.symbol}`}
                  className="p-4 rounded-xl bg-slate-950/75 border border-slate-800 hover:border-emerald-900/70 transition-colors flex flex-col justify-between gap-2.5"
                >
                  {/* Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          data-testid={`plan-asset-btn-${h.symbol}`}
                          onClick={() => handleOpenAssetModal(h.symbol)}
                          className="font-mono text-sm font-bold text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
                        >
                          {h.symbol}
                        </button>
                        <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/70">
                          {h.category}
                        </span>
                        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                          {h.role}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 truncate">{h.name}</p>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-base font-mono font-bold text-slate-100 block leading-none">
                        {h.weight_pct}%
                      </span>
                      <span className="text-xs font-mono text-slate-400">Weight</span>
                    </div>
                  </div>

                  {/* Amount & Units */}
                  <div className="grid grid-cols-2 gap-2 text-xs font-mono bg-[#07110D]/80 px-3 py-2 rounded-lg border border-slate-800/80">
                    <div>
                      <span className="text-xs text-slate-400 block">Amount</span>
                      <span className="font-bold text-slate-100 text-[13px]">{formatMoney(h.allocated_amount, 'INR')}</span>
                    </div>
                    <div>
                      <span className="text-xs text-slate-400 block">Units</span>
                      <span className="text-cyan-300 font-semibold text-[13px]">
                        {h.allow_fractional ? Number(h.units).toFixed(4) : h.units} {h.unit_label}
                      </span>
                      {h.cash_residual > 0 && (
                        <span className="text-xs text-amber-300 block">
                          +{formatMoney(h.cash_residual, 'INR')} leftover
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Reason + (i) Tooltip + Swap/Remove */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-slate-300 min-w-0 flex-1">
                      <span className="truncate">{shortReasonSummary(h)}</span>
                      <InfoTooltip
                        definition={h.reason}
                        hint={`Source: ${h.source_provider || 'Real Market Feed'}`}
                        testId={`plan-reason-tooltip-${h.symbol}`}
                      />
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <select
                        aria-label={`Swap ${h.symbol}`}
                        data-testid={`plan-swap-select-${h.symbol}`}
                        value={swapSelection[h.symbol] || ''}
                        onChange={(e) =>
                          setSwapSelection((prev) => ({ ...prev, [h.symbol]: e.target.value }))
                        }
                        className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-xs text-slate-200 max-w-[110px]"
                      >
                        <option value="">Swap...</option>
                        {addableAssets.map((a) => (
                          <option key={a.symbol} value={a.symbol}>
                            {a.symbol} ({a.category})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        data-testid={`plan-swap-btn-${h.symbol}`}
                        disabled={recalculating || !swapSelection[h.symbol]}
                        onClick={() =>
                          runRecalculate('swap', {
                            target_symbol: h.symbol,
                            replacement_symbol: swapSelection[h.symbol]
                          })
                        }
                        className="p-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-40 text-cyan-300 border border-cyan-500/30"
                        title={`Swap ${h.symbol}`}
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-testid={`plan-remove-${h.symbol}`}
                        disabled={recalculating || activePlan.holdings.length <= 3}
                        onClick={() => runRecalculate('remove', { target_symbol: h.symbol })}
                        className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-40 text-rose-300 border border-rose-500/30"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Manual Add Asset Bar */}
            <div className="pt-2.5 border-t border-slate-800 flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-400">Add asset (incl. Forex):</span>
              <select
                data-testid="plan-add-select"
                value={addSymbol}
                onChange={(e) => setAddSymbol(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 w-full sm:w-auto min-w-0 max-w-full"
              >
                <option value="">Select asset...</option>
                {addableAssets.map((a) => (
                  <option key={a.symbol} value={a.symbol}>
                    {a.symbol} — {a.name} ({a.category})
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  max="35"
                  aria-label="Add asset weight percent"
                  value={addWeight}
                  onChange={(e) => setAddWeight(Number(e.target.value))}
                  className="w-14 bg-slate-950 border border-slate-800 rounded-xl px-2 py-1.5 text-xs font-mono text-center text-slate-100"
                />
                <span className="text-xs text-slate-400 font-mono">%</span>
                <button
                  type="button"
                  data-testid="plan-add-btn"
                  disabled={recalculating || !addSymbol}
                  onClick={() => {
                    runRecalculate('add', {
                      replacement_symbol: addSymbol,
                      replacement_weight_pct: Number(addWeight) || 10
                    });
                    setAddSymbol('');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 text-emerald-300 border border-emerald-500/35 text-xs font-medium"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          </div>

          {/* Original vs Edited Comparison */}
          {editedPlan && originalPlan && (
            <div
              data-testid="plan-comparison-panel"
              className="glass-card rounded-2xl p-4 border border-cyan-500/30 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-100">
                  Original Plan vs. Your Edited Plan
                </h3>
                <span className="text-xs font-mono text-cyan-300">
                  Risk Score change: {originalPlan.metrics.risk_score} → {editedPlan.metrics.risk_score}{' '}
                  ({riskDelta >= 0 ? `+${riskDelta}` : riskDelta})
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                  <span className="text-xs font-mono uppercase text-slate-400 font-semibold block">
                    Original ({originalPlan.holdings.length} holdings)
                  </span>
                  <div className="grid grid-cols-2 gap-2 font-mono">
                    <div>Risk: <strong className="text-slate-100">{originalPlan.metrics.risk_score}/100</strong></div>
                    <div>Vol: <strong className="text-amber-400">{originalPlan.metrics.annualized_volatility}%</strong></div>
                    <div>Worst DD: <strong className="text-rose-400">{originalPlan.metrics.worst_drawdown}%</strong></div>
                    <div>Typical (p50): <strong className="text-emerald-400">{formatMoney(originalPlan.outcome_range.p50, 'INR', 0)}</strong></div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {originalPlan.holdings.map((h) => (
                      <span key={h.symbol} className="text-xs font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-300">
                        {h.symbol}: {h.weight_pct}%
                      </span>
                    ))}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-emerald-500/30 space-y-2">
                  <span className="text-xs font-mono uppercase text-emerald-400 font-semibold block">
                    Edited ({editedPlan.holdings.length} holdings)
                  </span>
                  <div className="grid grid-cols-2 gap-2 font-mono">
                    <div>Risk: <strong className="text-slate-100">{editedPlan.metrics.risk_score}/100</strong></div>
                    <div>Vol: <strong className="text-amber-400">{editedPlan.metrics.annualized_volatility}%</strong></div>
                    <div>Worst DD: <strong className="text-rose-400">{editedPlan.metrics.worst_drawdown}%</strong></div>
                    <div>Typical (p50): <strong className="text-emerald-400">{formatMoney(editedPlan.outcome_range.p50, 'INR', 0)}</strong></div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {editedPlan.holdings.map((h) => (
                      <span key={h.symbol} className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-950/50 border border-emerald-800/60 text-emerald-200">
                        {h.symbol}: {h.weight_pct}%
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Historical Backtest Curve & Saved Plans */}
          <div
            data-testid="plan-backtest-card"
            className="glass-card rounded-2xl p-4 border border-slate-800 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-100">Historical Backtest Performance</h3>
                <p className="text-[13px] text-slate-400">
                  Backtest value: <span className="font-mono text-emerald-300 font-semibold">{formatMoney(activePlan.metrics.backtest_final_value, 'INR', 0)}</span> • Worst drawdown:{' '}
                  <span className="font-mono text-rose-400 font-semibold">{activePlan.metrics.worst_drawdown}%</span>
                </p>
              </div>
              <span className="text-xs font-mono text-slate-400">hypothetical, not guaranteed</span>
            </div>

            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%" debounce={120}>
                <AreaChart data={activePlan.backtest_series || []}>
                  <defs>
                    <linearGradient id="planBackGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="date" stroke="#475569" fontSize={12} tickLine={false} />
                  <YAxis stroke="#475569" fontSize={12} tickLine={false} domain={['auto', 'auto']} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }}
                    formatter={(v) => [formatMoney(v, 'INR'), 'Value']}
                  />
                  <Area type="monotone" dataKey="portfolio_value" stroke="#10b981" strokeWidth={2} fill="url(#planBackGrad)" />
                  <Area type="monotone" dataKey="benchmark_value" stroke="#64748b" strokeWidth={1.5} strokeDasharray="3 3" fillOpacity={0} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Saved Plans Loader (SQLite) */}
      {savedPlans.length > 0 && (
        <div
          data-testid="saved-plans-bar"
          className="glass-card rounded-2xl p-4 border border-slate-800 space-y-2"
        >
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-cyan-400" />
            <span className="text-sm font-semibold text-slate-200">
              Saved Personalized Plans ({savedPlans.length})
            </span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {savedPlans.map((sp) => (
              <div
                key={sp.id}
                data-testid={`saved-plan-card-${sp.name}`}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-slate-700 text-xs shrink-0"
              >
                <button
                  type="button"
                  onClick={() => handleLoadSavedPlan(sp)}
                  className="text-left"
                >
                  <span className="font-semibold text-slate-100 block">{sp.name}</span>
                  <span className="text-xs font-mono text-slate-400">
                    {formatMoney(sp.amount_inr, 'INR', 0)} • {sp.risk_level} • {sp.years}Y
                    {sp.edited_plan ? ' (Edited)' : ''}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSavedPlan(sp.id)}
                  className="p-1 text-slate-500 hover:text-rose-400"
                  aria-label={`Delete saved plan ${sp.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Asset Detail Modal on Symbol Click */}
      <AssetDetailModal
        assetDetail={selectedAssetDetail}
        onClose={() => setSelectedAssetDetail(null)}
        onAskAI={onAskAI}
      />
    </div>
  );
}
