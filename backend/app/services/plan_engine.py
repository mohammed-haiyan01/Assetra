"""
Explainable Personalized Plan Engine for Assetra.

Reuses:
- Existing DB Asset & 5-year HistoricalPrice records (strictly excluding synthetic-only assets)
- ml_engine.run_asset_risk_clustering (K-Means Lower/Moderate/Higher risk tiers)
- quant_engine.compute_portfolio_simulation & compute_units_and_residual
- risk.get_asset_prices_data (multi-calendar LOCF + USD/INR alignment)
- Optionally ai_advisor Gemini API key ONLY for clear rephrasing of already-computed reasons
"""

from __future__ import annotations

import logging
import math
from typing import Any, Callable, Dict, List, Optional, Tuple

import numpy as np
from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..config.plan_rules import (
    CRYPTO_MAX_PCT_BY_RISK,
    EDUCATIONAL_DISCLAIMER,
    EQUITY_CATEGORIES,
    EXCLUDED_DEFAULT_CATEGORIES,
    MAX_YEARS,
    MIN_AMOUNT_INR,
    MIN_YEARS,
    ROLE_BY_CATEGORY,
    SINGLE_ASSET_CAP_PCT,
    TARGET_ALLOCATION_RULES,
    horizon_bucket_for_years,
    normalize_risk_level,
)
from ..models import Asset, HistoricalPrice
from ..routers.risk import get_asset_prices_data
from .ml_engine import extract_asset_cluster_features, run_asset_risk_clustering
from .quant_engine import compute_portfolio_simulation, compute_units_and_residual

logger = logging.getLogger(__name__)


def validate_plan_inputs(amount_inr: float, risk_level: str, years: int) -> Tuple[float, str, int]:
    try:
        amt = float(amount_inr)
    except Exception:
        raise HTTPException(status_code=400, detail="Amount in rupees must be a valid number.")
    if amt < MIN_AMOUNT_INR:
        raise HTTPException(
            status_code=400,
            detail=f"Minimum amount is ₹{int(MIN_AMOUNT_INR):,}. Provided ₹{amt:,.2f}.",
        )
    try:
        norm_risk = normalize_risk_level(risk_level)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    try:
        yrs = int(years)
    except Exception:
        raise HTTPException(status_code=400, detail="Time period must be an integer between 1 and 10 years.")
    if yrs < MIN_YEARS or yrs > MAX_YEARS:
        raise HTTPException(
            status_code=400,
            detail=f"Time period must be between {MIN_YEARS} and {MAX_YEARS} years.",
        )
    return round(amt, 2), norm_risk, yrs


def _load_real_asset_records(db: Session) -> Tuple[Dict[str, Asset], Dict[str, Dict[str, Any]], Dict[str, str]]:
    """
    Loads all real-data assets along with their 5-year daily series and ML risk clusters.
    Synthetic-only assets are strictly identified and excluded from plan selection.
    """
    assets = db.query(Asset).order_by(Asset.id.asc()).all()
    asset_map = {a.symbol: a for a in assets}

    all_hp = (
        db.query(HistoricalPrice.symbol, HistoricalPrice.date, HistoricalPrice.close_price, HistoricalPrice.data_source)
        .order_by(HistoricalPrice.date.asc())
        .all()
    )
    hp_by_sym: Dict[str, List[Tuple[str, float, str]]] = {}
    for sym, dt, pr, src in all_hp:
        hp_by_sym.setdefault(sym, []).append((dt, float(pr), (src or "synthetic").lower()))

    nifty_rows = [r for r in hp_by_sym.get("NIFTY50_INDEX", []) if r[2] == "real"]
    nifty_dates = [r[0] for r in nifty_rows] if len(nifty_rows) >= 30 else None
    nifty_prices = [r[1] for r in nifty_rows] if len(nifty_rows) >= 30 else None

    records = []
    real_data_info: Dict[str, Dict[str, Any]] = {}
    excluded_synthetic: Dict[str, str] = {}

    for a in assets:
        rows = hp_by_sym.get(a.symbol, [])
        asset_src = (a.data_source or "synthetic").lower()
        real_rows = [r for r in rows if r[2] == "real"] if asset_src == "real" else []

        if asset_src != "real" or len(real_rows) < 30:
            excluded_synthetic[a.symbol] = (
                "Synthetic demo data only (excluded from plans)"
                if asset_src != "real"
                else f"Insufficient real history ({len(real_rows)} days)"
            )
            records.append(
                {
                    "symbol": a.symbol,
                    "name": a.name,
                    "category": a.category,
                    "data_source": "synthetic",
                    "trading_days_per_year": a.trading_days_per_year or 252,
                    "dates": [r[0] for r in rows],
                    "prices": [r[1] for r in rows],
                }
            )
            continue

        dates = [r[0] for r in real_rows]
        prices = [r[1] for r in real_rows]
        records.append(
            {
                "symbol": a.symbol,
                "name": a.name,
                "category": a.category,
                "data_source": "real",
                "trading_days_per_year": a.trading_days_per_year or 252,
                "dates": dates,
                "prices": prices,
            }
        )
        feat = extract_asset_cluster_features(
            symbol=a.symbol,
            name=a.name,
            category=a.category,
            data_source="real",
            dates=dates,
            prices=prices,
            trading_days_per_year=a.trading_days_per_year or 252,
            nifty_dates=nifty_dates,
            nifty_prices=nifty_prices,
        )
        real_data_info[a.symbol] = {
            "asset": a,
            "dates": dates,
            "prices": prices,
            "days_available": len(prices),
            "volatility": feat["annualized_volatility"],
            "max_drawdown": feat["max_drawdown"],
            "cagr": feat["annualized_return"],
            "sharpe_ratio": float(a.sharpe_ratio),
            "nifty_correlation": feat["nifty_correlation"],
            "cluster_label": "Moderate risk",
        }

    cluster_res = run_asset_risk_clustering(records, nifty_dates=nifty_dates, nifty_prices=nifty_prices)
    for item in cluster_res.get("assets", []):
        sym = item["symbol"]
        if sym in real_data_info:
            real_data_info[sym]["cluster_label"] = item.get("cluster_label", "Moderate risk")

    return asset_map, real_data_info, excluded_synthetic


def _pair_correlation(dates_a: List[str], prices_a: List[float], dates_b: List[str], prices_b: List[float]) -> float:
    if len(prices_a) < 5 or len(prices_b) < 5:
        return 0.0
    map_a = {d: p for d, p in zip(dates_a, prices_a) if p > 0}
    map_b = {d: p for d, p in zip(dates_b, prices_b) if p > 0}
    common = sorted(set(map_a.keys()) & set(map_b.keys()))
    if len(common) < 5:
        return 0.0
    arr_a = np.array([map_a[d] for d in common], dtype=float)
    arr_b = np.array([map_b[d] for d in common], dtype=float)
    ra = np.diff(arr_a) / np.maximum(arr_a[:-1], 1e-8)
    rb = np.diff(arr_b) / np.maximum(arr_b[:-1], 1e-8)
    if np.std(ra) < 1e-10 or np.std(rb) < 1e-10:
        return 0.0
    c = float(np.corrcoef(ra, rb)[0, 1])
    return 0.0 if np.isnan(c) else c


def _score_candidate(
    sym: str,
    info: Dict[str, Any],
    risk_level: str,
    selected_infos: List[Dict[str, Any]],
) -> float:
    """
    Scores an asset using 5Y volatility, max drawdown, Sharpe ratio, correlation with already-chosen
    holdings, and ML risk cluster tier. Never ranks by past return alone.
    """
    vol = float(info["volatility"])
    mdd_abs = abs(float(info["max_drawdown"]))
    sharpe = float(info["sharpe_ratio"])
    cluster = info.get("cluster_label", "Moderate risk")

    if selected_infos:
        corrs = [
            _pair_correlation(info["dates"], info["prices"], s["dates"], s["prices"])
            for s in selected_infos
        ]
        avg_corr = float(np.mean(corrs))
    else:
        avg_corr = float(info.get("nifty_correlation", 0.0))

    if risk_level == "Low":
        cluster_bonus = 2.0 if cluster == "Lower risk" else (-0.5 if cluster == "Moderate risk" else -4.0)
        return (
            sharpe * 1.6
            - (vol / 8.0)
            - (mdd_abs / 22.0)
            - (avg_corr * 1.4)
            + cluster_bonus
        )

    if risk_level == "Moderate":
        cluster_bonus = 1.4 if cluster in ("Lower risk", "Moderate risk") else -2.0
        return (
            sharpe * 2.0
            - (vol / 16.0)
            - (mdd_abs / 35.0)
            - (avg_corr * 1.2)
            + cluster_bonus
        )

    # High risk: favors strong Sharpe & growth-capable Moderate/Higher clusters while still penalizing
    # deep correlated drawdowns rather than ranking on raw return alone.
    cluster_bonus = 1.5 if cluster in ("Moderate risk", "Higher risk") else 0.2
    return (
        sharpe * 2.2
        - (vol / 45.0)
        - (mdd_abs / 60.0)
        - (avg_corr * 1.0)
        + cluster_bonus
    )


def _assign_capped_weights(raw_weights: Dict[str, float], max_caps: Dict[str, float]) -> Dict[str, float]:
    """
    Normalizes weights to sum to 100.0 while respecting per-asset caps (<= 35% and crypto tier caps)
    using iterative water-filling.
    """
    if not raw_weights:
        raise HTTPException(status_code=400, detail="Plan must contain at least one asset.")

    total_cap = sum(max_caps.get(s, SINGLE_ASSET_CAP_PCT) for s in raw_weights)
    if total_cap + 1e-6 < 100.0:
        raise HTTPException(
            status_code=400,
            detail="Cannot keep every holding within the 35% single-asset cap with the remaining assets. Add an asset before removing.",
        )

    weights = {s: max(0.0, float(w)) for s, w in raw_weights.items()}
    if sum(weights.values()) <= 0:
        eq = 100.0 / len(weights)
        weights = {s: eq for s in weights}

    fixed: Dict[str, float] = {}
    remaining = dict(weights)

    for _ in range(len(weights) + 2):
        target_rem = 100.0 - sum(fixed.values())
        if not remaining:
            break
        rem_sum = sum(remaining.values())
        if rem_sum <= 0:
            scaled = {s: target_rem / len(remaining) for s in remaining}
        else:
            scaled = {s: (w / rem_sum) * target_rem for s, w in remaining.items()}

        over_capped = {s: val for s, val in scaled.items() if val > max_caps[s] + 1e-6}
        if not over_capped:
            for s, val in scaled.items():
                fixed[s] = val
            remaining = {}
            break
        for s in over_capped:
            fixed[s] = max_caps[s]
            remaining.pop(s, None)

    rounded = {s: round(v, 2) for s, v in fixed.items()}
    diff = round(100.0 - sum(rounded.values()), 2)
    if abs(diff) > 0:
        # Adjust the largest uncapped asset (or any asset that won't break cap)
        candidates = sorted(
            rounded.keys(),
            key=lambda s: max_caps[s] - rounded[s],
            reverse=True,
        )
        for c in candidates:
            new_v = round(rounded[c] + diff, 2)
            if 0.0 <= new_v <= max_caps[c]:
                rounded[c] = new_v
                break

    return rounded


def _simulate_outcome_range(
    portfolio_daily_returns: np.ndarray,
    initial_amount: float,
    years: int,
    annualization_days: int = 252,
    n_paths: int = 600,
    seed: int = 42,
) -> Dict[str, Any]:
    """
    Runs a seeded historical bootstrap over daily portfolio returns across `years * annualization_days`
    steps to produce p10 <= p50 <= p90 terminal rupee outcomes and chance of a loss.
    """
    if len(portfolio_daily_returns) < 5:
        val = round(float(initial_amount), 2)
        return {
            "p10": val,
            "p50": val,
            "p90": val,
            "chance_of_loss_pct": 0.0,
            "years": years,
            "simulations": n_paths,
            "seed": seed,
            "label": "Historical bootstrap outcome range (hypothetical, not guaranteed)",
        }

    rng = np.random.default_rng(int(seed))
    n_steps = max(1, int(years * annualization_days))
    block_size = 5
    n_blocks = max(1, math.ceil(n_steps / block_size))

    valid_starts = max(1, len(portfolio_daily_returns) - block_size + 1)
    start_indices = rng.integers(0, valid_starts, size=(n_paths, n_blocks))

    sampled = np.empty((n_paths, n_blocks * block_size), dtype=float)
    for b in range(block_size):
        sampled[:, b::block_size] = portfolio_daily_returns[start_indices + b]
    sampled = sampled[:, :n_steps]

    growth_factors = np.prod(np.maximum(1.0 + sampled, 1e-6), axis=1)
    terminal_values = initial_amount * growth_factors

    p10 = round(float(np.percentile(terminal_values, 10)), 2)
    p50 = round(float(np.percentile(terminal_values, 50)), 2)
    p90 = round(float(np.percentile(terminal_values, 90)), 2)
    chance_of_loss = round(float(np.mean(terminal_values < initial_amount) * 100.0), 1)

    return {
        "p10": p10,
        "p50": p50,
        "p90": p90,
        "chance_of_loss_pct": chance_of_loss,
        "years": years,
        "simulations": n_paths,
        "seed": int(seed),
        "label": "Historical bootstrap outcome range (hypothetical, not guaranteed)",
    }


def _compute_risk_score(ann_vol: float, max_dd: float, crypto_weight: float) -> int:
    raw = (float(ann_vol) * 1.9) + (abs(float(max_dd)) * 0.45) + (float(crypto_weight) * 0.5)
    return int(max(5, min(99, round(raw))))


def _maybe_rephrase_reason_with_llm(base_reason: str, symbol: str, key_numbers: List[str]) -> str:
    """
    Rephrases an already grounded numeric reason ONLY when GEMINI_API_KEY is set and valid.
    Verifies every key metric number remains present; silently falls back on any failure.
    """
    try:
        from .ai_advisor import get_gemini_api_key

        api_key = get_gemini_api_key()
        if not api_key:
            return base_reason

        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)
        prompt = (
            f"Rephrase this 1-sentence educational portfolio rationale for {symbol} clearly in neutral language. "
            "Keep EVERY exact number, percentage, day count, and source name intact. "
            "Never add new numbers, prices, guarantees, or buy/sell commands. Use 'you may want to consider'.\n\n"
            f"Text: {base_reason}"
        )
        resp = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=types.GenerateContentConfig(temperature=0.2, max_output_tokens=160),
        )
        text = (resp.text or "").strip()
        if not text:
            return base_reason
        lowered = text.lower()
        if any(bad in lowered for bad in ("buy ", "sell ", "maximum profit", "expected profit", "guaranteed")):
            return base_reason
        if all(num in text for num in key_numbers):
            return text
    except Exception:
        pass
    return base_reason


def _build_plan_payload(
    amount_inr: float,
    risk_level: str,
    years: int,
    weights_dict: Dict[str, float],
    target_class_weights: Dict[str, float],
    rule_explanation: str,
    real_data_info: Dict[str, Dict[str, Any]],
    asset_map: Dict[str, Asset],
    db: Session,
    seed: int = 42,
    use_llm_rephrase: bool = False,
    on_stage: Optional[Callable[[str, str], None]] = None,
) -> Dict[str, Any]:
    symbols = list(weights_dict.keys())
    usdinr_asset = asset_map.get("USDINR")
    usdinr_spot = float(usdinr_asset.current_price) if usdinr_asset else 84.20

    allow_frac_map = {s: bool(asset_map[s].allow_fractional) for s in symbols}
    dates, mat, ann_days = get_asset_prices_data(symbols, db, base_currency="INR")

    sim_res = compute_portfolio_simulation(
        dates=dates,
        symbols=symbols,
        prices_matrix=mat,
        weights_dict=weights_dict,
        initial_amount=amount_inr,
        annualization_days=ann_days,
        allow_fractional_map=allow_frac_map,
    )

    # Reconstruct daily portfolio returns cleanly for Monte Carlo / historical bootstrap
    weights_vec = np.array([weights_dict[s] for s in symbols], dtype=float)
    weights_vec = weights_vec / np.sum(weights_vec)
    start_p = np.maximum(mat[0], 1e-8)
    units_hist = np.zeros(len(symbols), dtype=float)
    res_hist = np.zeros(len(symbols), dtype=float)
    for i, sym in enumerate(symbols):
        ur = compute_units_and_residual(amount_inr * weights_vec[i], start_p[i], allow_fractional=allow_frac_map[sym])
        units_hist[i] = ur["units"]
        res_hist[i] = ur["cash_residual"]
    port_vals = np.sum(mat * units_hist, axis=1) + np.sum(res_hist)
    port_daily_returns = np.diff(port_vals) / np.maximum(port_vals[:-1], 1e-8)

    outcome_range = _simulate_outcome_range(
        port_daily_returns,
        initial_amount=amount_inr,
        years=years,
        annualization_days=ann_days,
        seed=seed,
    )
    if on_stage:
        on_stage("outcomes", f"Simulated {outcome_range['simulations']} bootstrap paths over {years}Y")

    corr_mat = np.array(sim_res["correlation_matrix"]["matrix"], dtype=float)
    holdings: List[Dict[str, Any]] = []
    allocated_amounts: List[float] = []
    category_breakdown: Dict[str, float] = {}
    crypto_weight = 0.0

    for idx, sym in enumerate(symbols):
        w = round(float(weights_dict[sym]), 2)
        allocated_amounts.append(round((w / 100.0) * amount_inr, 2))

    # Reconcile rupee rounding residual onto the holding with largest weight
    rupee_diff = round(amount_inr - sum(allocated_amounts), 2)
    if allocated_amounts and abs(rupee_diff) > 0:
        max_idx = int(np.argmax([weights_dict[s] for s in symbols]))
        allocated_amounts[max_idx] = round(allocated_amounts[max_idx] + rupee_diff, 2)

    for idx, sym in enumerate(symbols):
        asset = asset_map[sym]
        info = real_data_info[sym]
        w = round(float(weights_dict[sym]), 2)
        alloc_amt = allocated_amounts[idx]

        native_price = float(asset.current_price)
        fx_rate = usdinr_spot if (asset.currency or "INR").upper() == "USD" else 1.0
        price_in_inr = round(native_price * fx_rate, 2)

        ur = compute_units_and_residual(alloc_amt, price_in_inr, allow_fractional=bool(asset.allow_fractional))
        units_val = int(ur["units"]) if (not asset.allow_fractional and ur["units"] >= 1) else round(float(ur["units"]), 4)
        cash_res = round(float(ur["cash_residual"]), 2)

        category_breakdown[asset.category] = round(category_breakdown.get(asset.category, 0.0) + w, 2)
        if asset.category == "Cryptocurrencies":
            crypto_weight += w

        # Mean correlation of this asset with the OTHER assets in the plan
        if len(symbols) > 1:
            other_corrs = [float(corr_mat[idx, j]) for j in range(len(symbols)) if j != idx]
            plan_corr = round(float(np.mean(other_corrs)), 2)
        else:
            plan_corr = 1.0

        role = ROLE_BY_CATEGORY.get(asset.category, {}).get(risk_level, "Portfolio Holding")
        vol_str = f"{info['volatility']:.2f}%"
        mdd_str = f"{info['max_drawdown']:.2f}%"
        sharpe_str = f"{info['sharpe_ratio']:.2f}"
        corr_str = f"{plan_corr:.2f}"
        days_str = str(info["days_available"])
        provider_str = asset.source_provider or "Real Market Feed"

        reason = (
            f"You may want to consider {sym} as a {role} ({info['cluster_label']} ML cluster): "
            f"{vol_str} 5Y volatility, {mdd_str} max drawdown, {sharpe_str} Sharpe ratio, "
            f"and {corr_str} correlation with the rest of the plan across {days_str} real days ({provider_str})."
        )
        if not asset.allow_fractional and units_val == 0 and cash_res > 0:
            reason += f" Because {sym} requires whole shares (₹{price_in_inr:,.2f}/share), ₹{cash_res:,.2f} remains as uninvested leftover cash."

        if use_llm_rephrase:
            reason = _maybe_rephrase_reason_with_llm(reason, sym, [vol_str, mdd_str, corr_str, days_str])

        holdings.append(
            {
                "symbol": sym,
                "name": asset.name,
                "category": asset.category,
                "weight_pct": w,
                "allocated_amount": alloc_amt,
                "units": units_val,
                "cash_residual": cash_res,
                "unit_label": asset.unit_label,
                "allow_fractional": bool(asset.allow_fractional),
                "native_price": native_price,
                "native_currency": asset.currency,
                "fx_rate_to_inr": round(fx_rate, 4),
                "price_in_inr": price_in_inr,
                "role": role,
                "cluster_label": info["cluster_label"],
                "volatility_1y": round(float(info["volatility"]), 2),
                "max_drawdown": round(float(info["max_drawdown"]), 2),
                "sharpe_ratio": round(float(info["sharpe_ratio"]), 2),
                "plan_correlation": plan_corr,
                "days_available": info["days_available"],
                "data_source": "real",
                "source_provider": provider_str,
                "reason": reason,
            }
        )

    if on_stage:
        on_stage("reasons", f"Grounded educational reasons written for {len(holdings)} holdings")

    m = sim_res["metrics"]
    risk_score = _compute_risk_score(m["annualized_volatility"], m["max_drawdown"], crypto_weight)
    total_cash_residual = round(sum(h["cash_residual"] for h in holdings), 2)
    total_invested_units = round(amount_inr - total_cash_residual, 2)

    return {
        "inputs": {
            "amount_inr": amount_inr,
            "risk_level": risk_level,
            "years": years,
            "seed": int(seed),
        },
        "target_class_weights": target_class_weights,
        "category_breakdown": category_breakdown,
        "holdings": holdings,
        "total_allocated_inr": round(sum(h["allocated_amount"] for h in holdings), 2),
        "total_invested_in_units_inr": total_invested_units,
        "total_cash_residual_inr": total_cash_residual,
        "metrics": {
            "risk_score": risk_score,
            "risk_category": m["risk_category"],
            "expected_cagr": m["expected_cagr"],
            "annualized_volatility": m["annualized_volatility"],
            "sharpe_ratio": m["sharpe_ratio"],
            "max_drawdown": m["max_drawdown"],
            "worst_drawdown": m["max_drawdown"],
            "var_95": m["var_95"],
            "diversification_score": m["diversification_score"],
            "herfindahl_index": m["herfindahl_index"],
            "backtest_final_value": m["total_value"],
            "backtest_pnl_pct": m["total_pnl_pct"],
        },
        "backtest_series": sim_res["backtest_series"],
        "outcome_range": outcome_range,
        "rule_explanation": rule_explanation,
        "disclaimer": EDUCATIONAL_DISCLAIMER,
    }


def generate_personalized_plan(
    db: Session,
    amount_inr: float,
    risk_level: str,
    years: int,
    seed: int = 42,
    use_llm_rephrase: bool = False,
    on_stage: Optional[Callable[[str, str], None]] = None,
) -> Dict[str, Any]:
    """
    Generates an explainable multi-asset educational plan using the editable rule table,
    5-year metrics, ML clusters, affordability rules, and historical bootstrap outcome ranges.
    """
    amt, norm_risk, yrs = validate_plan_inputs(amount_inr, risk_level, years)
    if on_stage:
        on_stage("validating", f"Validated ₹{amt:,.0f}, {norm_risk} risk, {yrs}Y")

    bucket = horizon_bucket_for_years(yrs)
    base_targets = dict(TARGET_ALLOCATION_RULES[norm_risk][bucket])

    asset_map, real_data_info, excluded_synthetic = _load_real_asset_records(db)
    if not real_data_info:
        raise HTTPException(
            status_code=400,
            detail="No real historical assets available. Please sync live market data in Settings.",
        )

    # Filter out Forex (excluded by default) and synthetic assets
    eligible_by_cat: Dict[str, List[str]] = {}
    for sym, info in real_data_info.items():
        cat = info["asset"].category
        if cat in EXCLUDED_DEFAULT_CATEGORIES:
            continue
        eligible_by_cat.setdefault(cat, []).append(sym)

    # Adjust target class weights ONLY if an asset class has no real assets OR if a small rupee budget
    # cannot buy even 1 whole share of the cheapest Indian Stock (shifts to equity Mutual Funds).
    target_weights = dict(base_targets)
    notes: List[str] = [
        f"Rule table ({norm_risk} risk, {yrs}y -> {bucket} horizon): Equity {sum(base_targets.get(c, 0) for c in EQUITY_CATEGORIES):.0f}%, Gold {base_targets.get('Gold', 0):.0f}%, Crypto {base_targets.get('Cryptocurrencies', 0):.0f}%."
    ]

    for cat in list(target_weights.keys()):
        if target_weights[cat] > 0 and not eligible_by_cat.get(cat):
            redirected = target_weights.pop(cat, 0.0)
            target_weights["Mutual Funds"] = target_weights.get("Mutual Funds", 0.0) + redirected
            notes.append(f"Shifted {redirected:.0f}% from {cat} because no non-synthetic {cat} series were available.")

    # Small amount affordability check for whole-share Indian Stocks
    ind_pct = target_weights.get("Indian Stocks", 0.0)
    if ind_pct > 0 and eligible_by_cat.get("Indian Stocks"):
        ind_budget = amt * (ind_pct / 100.0)
        cheapest_ind = min(float(asset_map[s].current_price) for s in eligible_by_cat["Indian Stocks"])
        if ind_budget < cheapest_ind:
            target_weights["Indian Stocks"] = 0.0
            target_weights["Mutual Funds"] = target_weights.get("Mutual Funds", 0.0) + ind_pct
            notes.append(
                f"Small-amount rule (₹{amt:,.0f}): ₹{ind_budget:,.0f} allocated to whole-share Indian stocks cannot buy 1 share "
                f"(cheapest ₹{cheapest_ind:,.0f}), so {ind_pct:.0f}% shifted to fractional equity Mutual Funds."
            )

    # Ensure no single class target exceeds realistic capacity (#assets * 35%)
    for cat in list(target_weights.keys()):
        cap = len(eligible_by_cat.get(cat, [])) * SINGLE_ASSET_CAP_PCT
        if target_weights[cat] > cap and cap > 0:
            excess = target_weights[cat] - cap
            target_weights[cat] = cap
            fallback_cat = "Gold" if cat == "Mutual Funds" else "Mutual Funds"
            target_weights[fallback_cat] = target_weights.get(fallback_cat, 0.0) + excess

    if on_stage:
        active_classes = sum(1 for v in target_weights.values() if v > 0)
        on_stage("mix", f"Applied {norm_risk}/{bucket} mix across {active_classes} asset classes")

    # Order classes: Gold & Mutual Funds first (anchors), then Equities, then Crypto
    selection_order = ["Gold", "Mutual Funds", "Indian Stocks", "US Stocks", "Cryptocurrencies"]
    raw_weights: Dict[str, float] = {}
    selected_infos: List[Dict[str, Any]] = []

    for cat in selection_order:
        cat_pct = float(target_weights.get(cat, 0.0))
        if cat_pct <= 0:
            continue
        candidates = eligible_by_cat.get(cat, [])
        if not candidates:
            continue

        cat_budget = amt * (cat_pct / 100.0)
        # Filter Indian Stocks cleanly to affordable ones when possible
        if cat == "Indian Stocks":
            affordable = [s for s in candidates if float(asset_map[s].current_price) <= cat_budget]
            if affordable:
                candidates = affordable

        # Rank candidates dynamically with correlation against already selected anchors
        ranked: List[Tuple[str, float]] = []
        temp_selected = list(selected_infos)
        pool = list(candidates)

        min_slots = max(1, math.ceil(cat_pct / SINGLE_ASSET_CAP_PCT))
        desired_slots = min_slots
        if cat_pct >= 18.0 and len(pool) >= 2:
            if cat == "Indian Stocks":
                # Split across 2 stocks only if budget comfortably buys whole shares in both
                sorted_prices = sorted(float(asset_map[s].current_price) for s in pool)
                if cat_budget >= (sorted_prices[0] + sorted_prices[1]) * 1.1:
                    desired_slots = 2
            else:
                desired_slots = 2
        if cat == "Mutual Funds" and cat_pct >= 36.0 and len(pool) >= 3:
            desired_slots = 3
        desired_slots = min(desired_slots, len(pool))

        chosen_for_cat: List[str] = []
        for _ in range(desired_slots):
            best_sym = max(
                pool,
                key=lambda s: _score_candidate(s, real_data_info[s], norm_risk, temp_selected),
            )
            chosen_for_cat.append(best_sym)
            ranked.append((best_sym, _score_candidate(best_sym, real_data_info[best_sym], norm_risk, temp_selected)))
            temp_selected.append(real_data_info[best_sym])
            pool.remove(best_sym)

        selected_infos.extend(real_data_info[s] for s in chosen_for_cat)

        # Distribute category percentage across chosen assets proportional to soft score rank, capped at 35%
        if len(chosen_for_cat) == 1:
            raw_weights[chosen_for_cat[0]] = min(SINGLE_ASSET_CAP_PCT, cat_pct)
        else:
            # Anchor gets slightly higher share while respecting 35% single-asset cap
            raw_shares = [1.25 if i == 0 else (1.0 if i == 1 else 0.85) for i in range(len(chosen_for_cat))]
            sum_sh = sum(raw_shares)
            assigned = [round((sh / sum_sh) * cat_pct, 2) for sh in raw_shares]
            for i, sym in enumerate(chosen_for_cat):
                raw_weights[sym] = min(SINGLE_ASSET_CAP_PCT, assigned[i])

    if on_stage:
        on_stage("comparing", f"Scored {len(real_data_info)} real-data assets on 5Y metrics & correlation")

    max_caps = {
        s: (
            min(SINGLE_ASSET_CAP_PCT, CRYPTO_MAX_PCT_BY_RISK[norm_risk])
            if asset_map[s].category == "Cryptocurrencies"
            else SINGLE_ASSET_CAP_PCT
        )
        for s in raw_weights
    }
    final_weights = _assign_capped_weights(raw_weights, max_caps)
    if on_stage:
        on_stage("caps", f"Enforced {SINGLE_ASSET_CAP_PCT:.0f}% asset cap & {CRYPTO_MAX_PCT_BY_RISK[norm_risk]:.0f}% crypto cap")

    plan = _build_plan_payload(
        amount_inr=amt,
        risk_level=norm_risk,
        years=yrs,
        weights_dict=final_weights,
        target_class_weights={k: round(v, 2) for k, v in target_weights.items() if v > 0},
        rule_explanation=" ".join(notes),
        real_data_info=real_data_info,
        asset_map=asset_map,
        db=db,
        seed=seed,
        use_llm_rephrase=use_llm_rephrase,
        on_stage=on_stage,
    )
    plan["excluded_synthetic_assets"] = excluded_synthetic
    return plan


def recalculate_personalized_plan(
    db: Session,
    amount_inr: float,
    risk_level: str,
    years: int,
    items: List[Dict[str, Any]],
    action: str = "reweight",
    target_symbol: Optional[str] = None,
    replacement_symbol: Optional[str] = None,
    replacement_weight_pct: float = 10.0,
    seed: int = 42,
    use_llm_rephrase: bool = False,
) -> Dict[str, Any]:
    """
    Applies Remove, Swap, Add, or Reweight edits while enforcing the 35% single-asset cap,
    excluding synthetic assets, and allowing manual Forex additions.
    """
    amt, norm_risk, yrs = validate_plan_inputs(amount_inr, risk_level, years)
    asset_map, real_data_info, excluded_synthetic = _load_real_asset_records(db)

    weights_in: Dict[str, float] = {}
    for it in items:
        sym = (it.get("symbol") or "").strip().upper()
        w = float(it.get("weight_pct") or 0.0)
        if not sym or w < 0:
            continue
        if sym in excluded_synthetic or sym not in real_data_info:
            raise HTTPException(
                status_code=400,
                detail=f"{sym} has synthetic/unavailable data and cannot be included in a plan.",
            )
        weights_in[sym] = weights_in.get(sym, 0.0) + w

    act = (action or "reweight").strip().lower()
    tgt = (target_symbol or "").strip().upper() if target_symbol else None
    rep = (replacement_symbol or "").strip().upper() if replacement_symbol else None

    if rep:
        if rep not in asset_map:
            raise HTTPException(status_code=404, detail=f"Asset {rep} not found.")
        if rep in excluded_synthetic or rep not in real_data_info:
            raise HTTPException(
                status_code=400,
                detail=f"{rep} uses synthetic demo data only and cannot be added to a plan.",
            )

    if act == "remove":
        if not tgt or tgt not in weights_in:
            raise HTTPException(status_code=400, detail=f"Asset {tgt} is not in the current plan.")
        if len(weights_in) <= 3:
            raise HTTPException(
                status_code=400,
                detail="Cannot remove asset: at least 3 holdings are required so no asset exceeds the 35% cap.",
            )
        weights_in.pop(tgt)
    elif act == "swap":
        if not tgt or tgt not in weights_in:
            raise HTTPException(status_code=400, detail=f"Asset {tgt} to replace is not in the plan.")
        if not rep:
            raise HTTPException(status_code=400, detail="replacement_symbol is required for swap.")
        if rep == tgt:
            raise HTTPException(status_code=400, detail="Replacement asset must differ from current asset.")
        old_w = weights_in.pop(tgt)
        weights_in[rep] = min(SINGLE_ASSET_CAP_PCT, weights_in.get(rep, 0.0) + old_w)
    elif act == "add":
        if not rep:
            raise HTTPException(status_code=400, detail="replacement_symbol is required for add.")
        if rep in weights_in:
            raise HTTPException(status_code=400, detail=f"{rep} is already in the plan.")
        add_w = min(SINGLE_ASSET_CAP_PCT, max(1.0, float(replacement_weight_pct or 10.0)))
        existing_sum = sum(weights_in.values())
        scale = (100.0 - add_w) / max(existing_sum, 1e-8)
        weights_in = {s: w * scale for s, w in weights_in.items()}
        weights_in[rep] = add_w

    max_caps = {
        s: (
            min(SINGLE_ASSET_CAP_PCT, CRYPTO_MAX_PCT_BY_RISK[norm_risk])
            if (act == "remove" and asset_map[s].category == "Cryptocurrencies")
            else SINGLE_ASSET_CAP_PCT
        )
        for s in weights_in
    }
    final_weights = _assign_capped_weights(weights_in, max_caps)

    bucket = horizon_bucket_for_years(yrs)
    target_class_weights = {
        k: v for k, v in TARGET_ALLOCATION_RULES[norm_risk][bucket].items() if v > 0
    }
    edit_note = f"User-edited allocation ({act})" + (f": {tgt} -> {rep}" if act == "swap" else f": removed {tgt}" if act == "remove" else f": added {rep}" if act == "add" else "")

    plan = _build_plan_payload(
        amount_inr=amt,
        risk_level=norm_risk,
        years=yrs,
        weights_dict=final_weights,
        target_class_weights=target_class_weights,
        rule_explanation=edit_note,
        real_data_info=real_data_info,
        asset_map=asset_map,
        db=db,
        seed=seed,
        use_llm_rephrase=use_llm_rephrase,
    )
    plan["excluded_synthetic_assets"] = excluded_synthetic
    return plan
