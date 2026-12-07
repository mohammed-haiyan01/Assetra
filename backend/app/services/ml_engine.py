from typing import Any, Dict, List, Optional, Tuple
import numpy as np
from sklearn.cluster import KMeans
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, silhouette_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from .quant_engine import compute_asset_metrics

ML_EDUCATIONAL_NOTE = (
    "Educational ML models trained on historical data. Not predictions you can rely on and not financial advice."
)


def compute_aligned_nifty_correlation(
    asset_dates: List[str],
    asset_prices: List[float],
    nifty_dates: List[str],
    nifty_prices: List[float],
) -> float:
    """
    Compute Pearson correlation between an asset's daily returns and NIFTY50_INDEX daily returns
    using LOCF alignment onto Nifty trading dates (prevents lookahead bias across 252d/260d/365d calendars).
    """
    if len(asset_prices) < 3 or len(nifty_prices) < 3:
        return 0.0

    asset_map = {d: float(p) for d, p in zip(asset_dates, asset_prices) if p > 0}
    nifty_map = {d: float(p) for d, p in zip(nifty_dates, nifty_prices) if p > 0}
    if not asset_map or not nifty_map:
        return 0.0

    common_dates = sorted(nifty_map.keys())
    first_asset_date = min(asset_map.keys())
    eval_dates = [d for d in common_dates if d >= first_asset_date]
    if len(eval_dates) < 3:
        return 0.0

    aligned_a = np.zeros(len(eval_dates), dtype=float)
    aligned_n = np.zeros(len(eval_dates), dtype=float)

    sorted_asset_keys = sorted(asset_map.keys())
    prior_keys = [k for k in sorted_asset_keys if k <= eval_dates[0]]
    last_a = asset_map[prior_keys[-1]] if prior_keys else asset_map[sorted_asset_keys[0]]

    for i, d in enumerate(eval_dates):
        if d in asset_map:
            last_a = asset_map[d]
        aligned_a[i] = last_a
        aligned_n[i] = nifty_map[d]

    ret_a = np.diff(aligned_a) / np.maximum(aligned_a[:-1], 1e-8)
    ret_n = np.diff(aligned_n) / np.maximum(aligned_n[:-1], 1e-8)

    if len(ret_a) < 3 or np.std(ret_a) < 1e-10 or np.std(ret_n) < 1e-10:
        return 0.0

    corr = float(np.corrcoef(ret_a, ret_n)[0, 1])
    if np.isnan(corr):
        return 0.0
    return round(corr, 4)


def extract_asset_cluster_features(
    symbol: str,
    name: str,
    category: str,
    data_source: str,
    dates: List[str],
    prices: List[float],
    trading_days_per_year: int,
    nifty_dates: Optional[List[str]] = None,
    nifty_prices: Optional[List[float]] = None,
) -> Dict[str, Any]:
    """Compute ML clustering features for one asset using its native market calendar."""
    metrics = compute_asset_metrics(prices, trading_days_per_year=trading_days_per_year)
    if symbol == "NIFTY50_INDEX":
        nifty_corr = 1.0
    elif nifty_dates and nifty_prices:
        nifty_corr = compute_aligned_nifty_correlation(dates, prices, nifty_dates, nifty_prices)
    else:
        nifty_corr = 0.0

    return {
        "symbol": symbol,
        "name": name,
        "category": category,
        "data_source": data_source,
        "trading_days_per_year": trading_days_per_year,
        "data_points": len(prices),
        "days_available": len(prices),
        "annualized_return": metrics["cagr"],
        "annualized_volatility": metrics["volatility"],
        "max_drawdown": metrics["max_drawdown"],
        "nifty_correlation": nifty_corr,
    }


def run_asset_risk_clustering(
    asset_records: List[Dict[str, Any]],
    nifty_dates: Optional[List[str]] = None,
    nifty_prices: Optional[List[float]] = None,
) -> Dict[str, Any]:
    """
    Standardize asset risk features (StandardScaler), evaluate silhouette scores for k = 2..6,
    fit K-Means (k = 3), and label clusters strictly by ascending average volatility:
    Lower risk < Moderate risk < Higher risk.
    Synthetic-only assets are excluded from ML training and returned in excluded_assets.
    """
    real_features: List[Dict[str, Any]] = []
    excluded_assets: List[Dict[str, Any]] = []

    for rec in asset_records:
        ds = (rec.get("data_source") or "synthetic").lower()
        prices = rec.get("prices") or []
        dates = rec.get("dates") or []
        if ds != "real" or len(prices) < 30:
            excluded_assets.append(
                {
                    "symbol": rec["symbol"],
                    "name": rec["name"],
                    "category": rec["category"],
                    "data_source": ds,
                    "reason": (
                        "Excluded: synthetic demo series only (ML models train exclusively on real data)."
                        if ds != "real"
                        else f"Excluded: insufficient real historical records ({len(prices)} < 30)."
                    ),
                }
            )
            continue

        feat = extract_asset_cluster_features(
            symbol=rec["symbol"],
            name=rec["name"],
            category=rec["category"],
            data_source="real",
            dates=dates,
            prices=prices,
            trading_days_per_year=int(rec.get("trading_days_per_year") or 252),
            nifty_dates=nifty_dates,
            nifty_prices=nifty_prices,
        )
        real_features.append(feat)

    if len(real_features) < 3:
        return {
            "status": "insufficient_real_data",
            "included_count": len(real_features),
            "excluded_count": len(excluded_assets),
            "chosen_k": 0,
            "silhouette_optimal_k": 0,
            "silhouette_scores": [],
            "selection_rationale": "At least 3 real-data assets are required for 3-cluster K-Means analysis.",
            "clusters": [],
            "assets": [],
            "excluded_assets": excluded_assets,
            "educational_note": ML_EDUCATIONAL_NOTE,
        }

    X = np.array(
        [
            [
                f["annualized_return"],
                f["annualized_volatility"],
                f["max_drawdown"],
                f["nifty_correlation"],
            ]
            for f in real_features
        ],
        dtype=float,
    )
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)

    # Evaluate k = 2..6 via silhouette score (bounded by n_samples - 1)
    max_k = min(6, len(real_features) - 1)
    silhouette_scores: List[Dict[str, Any]] = []
    for k in range(2, max_k + 1):
        km_k = KMeans(n_clusters=k, n_init=20, random_state=42)
        labels_k = km_k.fit_predict(X_scaled)
        score = float(silhouette_score(X_scaled, labels_k)) if len(set(labels_k)) > 1 else 0.0
        silhouette_scores.append({"k": k, "silhouette_score": round(score, 4)})

    optimal_entry = max(silhouette_scores, key=lambda item: item["silhouette_score"])
    silhouette_optimal_k = optimal_entry["k"]

    # Fit 3-cluster K-Means for Lower / Moderate / Higher risk tiers
    chosen_k = 3
    km3 = KMeans(n_clusters=chosen_k, n_init=20, random_state=42)
    raw_labels = km3.fit_predict(X_scaled)

    # Sort cluster IDs strictly by average annualized volatility (ascending)
    cluster_vols: List[Tuple[int, float]] = []
    for cid in range(chosen_k):
        members = [real_features[i] for i in range(len(real_features)) if raw_labels[i] == cid]
        avg_v = float(np.mean([m["annualized_volatility"] for m in members])) if members else 0.0
        cluster_vols.append((cid, avg_v))

    cluster_vols.sort(key=lambda pair: pair[1])
    tier_names = ["Lower risk", "Moderate risk", "Higher risk"]
    cid_to_label = {cid: tier_names[rank] for rank, (cid, _) in enumerate(cluster_vols)}
    cid_to_sorted_id = {cid: rank for rank, (cid, _) in enumerate(cluster_vols)}

    for idx, feat in enumerate(real_features):
        raw_cid = int(raw_labels[idx])
        feat["cluster_id"] = cid_to_sorted_id[raw_cid]
        feat["cluster_label"] = cid_to_label[raw_cid]

    clusters_summary: List[Dict[str, Any]] = []
    for rank, label in enumerate(tier_names):
        members = [f for f in real_features if f["cluster_label"] == label]
        clusters_summary.append(
            {
                "cluster_id": rank,
                "label": label,
                "count": len(members),
                "symbols": [m["symbol"] for m in members],
                "avg_return": round(float(np.mean([m["annualized_return"] for m in members])), 2) if members else 0.0,
                "avg_volatility": round(float(np.mean([m["annualized_volatility"] for m in members])), 2) if members else 0.0,
                "avg_drawdown": round(float(np.mean([m["max_drawdown"] for m in members])), 2) if members else 0.0,
                "avg_nifty_correlation": round(float(np.mean([m["nifty_correlation"] for m in members])), 4) if members else 0.0,
            }
        )

    k3_score = next((s["silhouette_score"] for s in silhouette_scores if s["k"] == 3), 0.0)
    rationale = (
        f"Silhouette score peaks at k={silhouette_optimal_k} ({optimal_entry['silhouette_score']}); "
        f"k=3 (silhouette {k3_score}) is used for the 3-tier Lower / Moderate / Higher risk grouping."
    )

    return {
        "status": "ok",
        "data_source": "real",
        "included_count": len(real_features),
        "excluded_count": len(excluded_assets),
        "chosen_k": chosen_k,
        "silhouette_optimal_k": silhouette_optimal_k,
        "silhouette_scores": silhouette_scores,
        "selection_rationale": rationale,
        "clusters": clusters_summary,
        "assets": real_features,
        "excluded_assets": excluded_assets,
        "educational_note": ML_EDUCATIONAL_NOTE,
    }


def _rolling_max_drawdown_pct(price_window: np.ndarray) -> float:
    if len(price_window) < 2:
        return 0.0
    peaks = np.maximum.accumulate(price_window)
    dds = (price_window - peaks) / np.maximum(peaks, 1e-8)
    return float(np.min(dds)) * 100.0


def build_volatility_dataset(
    dates: List[str],
    prices: List[float],
    trading_days_per_year: int = 252,
    horizon: int = 21,
) -> Dict[str, Any]:
    """
    Build strictly chronological feature/target rows with ZERO future leakage.
    At index t (in return space, where P[t+1] is the price on date dates[t+1]):
      - Features use ONLY returns <= t (up to decision date t_date = dates[t+1]):
        vol_21, vol_63, vol_126, ret_21, drawdown_63, vol_ratio
      - Target uses strictly future returns [t+1 : t+1+horizon] (next 21 trading days).
    """
    p = np.array(prices, dtype=float)
    if len(p) < 126 + horizon + 20:
        return {"rows": [], "latest_features": None, "latest_date": None}

    rets = np.diff(p) / np.maximum(p[:-1], 1e-8)
    scale = float(np.sqrt(float(trading_days_per_year))) * 100.0

    def _feat_at(ret_end_excl: int) -> Dict[str, float]:
        r21 = rets[ret_end_excl - 21 : ret_end_excl]
        r63 = rets[ret_end_excl - 63 : ret_end_excl]
        r126 = rets[ret_end_excl - 126 : ret_end_excl]
        v21 = float(np.std(r21, ddof=1)) * scale
        v63 = float(np.std(r63, ddof=1)) * scale
        v126 = float(np.std(r126, ddof=1)) * scale
        p_end_idx = ret_end_excl  # price index corresponding to last included return
        ret_21 = float((p[p_end_idx] / max(p[p_end_idx - 21], 1e-8) - 1.0) * 100.0)
        dd_63 = _rolling_max_drawdown_pct(p[p_end_idx - 63 : p_end_idx + 1])
        v_ratio = float(v21 / max(v63, 1e-4))
        return {
            "vol_21": round(v21, 4),
            "vol_63": round(v63, 4),
            "vol_126": round(v126, 4),
            "ret_21": round(ret_21, 4),
            "drawdown_63": round(dd_63, 4),
            "vol_ratio": round(v_ratio, 4),
        }

    rows: List[Dict[str, Any]] = []
    # For decision cut ret_end_excl in [126, len(rets) - horizon]:
    # past returns = rets[:ret_end_excl], future returns = rets[ret_end_excl : ret_end_excl + horizon]
    for ret_end_excl in range(126, len(rets) - horizon + 1):
        fut_rets = rets[ret_end_excl : ret_end_excl + horizon]
        target_vol = float(np.std(fut_rets, ddof=1)) * scale
        feats = _feat_at(ret_end_excl)
        decision_date = dates[ret_end_excl] if ret_end_excl < len(dates) else str(ret_end_excl)
        target_end_date = (
            dates[ret_end_excl + horizon]
            if (ret_end_excl + horizon) < len(dates)
            else str(ret_end_excl + horizon)
        )
        rows.append(
            {
                "ret_idx": ret_end_excl,
                "date": decision_date,
                "target_end_date": target_end_date,
                "features": feats,
                "baseline_vol": feats["vol_21"],
                "actual_vol": round(target_vol, 4),
            }
        )

    latest_features = _feat_at(len(rets))
    latest_date = dates[-1] if dates else None
    return {"rows": rows, "latest_features": latest_features, "latest_date": latest_date}


def run_volatility_forecast(
    symbol: str,
    name: str,
    category: str,
    data_source: str,
    dates: List[str],
    prices: List[float],
    trading_days_per_year: int = 252,
    horizon: int = 21,
) -> Dict[str, Any]:
    """
    Walk-forward chronological 21-day volatility forecast using Ridge Regression vs Naive Persistence Baseline.
    Strict non-overlapping gap: when predicting row i (decision at ret_idx_i), model trains ONLY on rows s
    whose target horizon completed strictly before ret_idx_i (s.ret_idx + horizon <= row_i.ret_idx).
    Never shuffles rows. Refuses to train on synthetic data.
    """
    ds = (data_source or "synthetic").lower()
    days_avail = len(prices)
    if ds != "real":
        return {
            "status": "excluded_synthetic",
            "symbol": symbol,
            "name": name,
            "category": category,
            "data_source": ds,
            "days_available": days_avail,
            "excluded": True,
            "reason": f"{symbol} only has synthetic demo data. ML forecasting does not train on synthetic series.",
            "educational_note": ML_EDUCATIONAL_NOTE,
        }

    ds_obj = build_volatility_dataset(
        dates=dates,
        prices=prices,
        trading_days_per_year=trading_days_per_year,
        horizon=horizon,
    )
    rows = ds_obj["rows"]
    if len(rows) < 55:
        return {
            "status": "insufficient_data",
            "symbol": symbol,
            "name": name,
            "category": category,
            "data_source": "real",
            "days_available": days_avail,
            "excluded": False,
            "reason": f"Insufficient real historical observations for {symbol} ({len(prices)} days).",
            "educational_note": ML_EDUCATIONAL_NOTE,
        }

    feature_names = ["vol_21", "vol_63", "vol_126", "ret_21", "drawdown_63", "vol_ratio"]
    X_all = np.array([[r["features"][fn] for fn in feature_names] for r in rows], dtype=float)
    y_all = np.array([r["actual_vol"] for r in rows], dtype=float)
    ret_idxs = np.array([r["ret_idx"] for r in rows], dtype=int)

    # Chronological initial test start (~55% of dataset so initial completed train set has >= 25 samples)
    split_pos = max(horizon + 20, int(len(rows) * 0.55))
    if split_pos >= len(rows) - 5:
        split_pos = len(rows) - 10

    # For multi-year datasets (>300 test days), step weekly (every 5 days) so all 18 assets run fast (<2s)
    # while preserving identical MAE/RMSE metrics between single-asset and 18-asset summary endpoints.
    eval_step = 5 if (len(rows) - split_pos) > 300 else 1
    end_horizons = ret_idxs + horizon

    preds_model: List[float] = []
    preds_baseline: List[float] = []
    actuals: List[float] = []
    test_series: List[Dict[str, Any]] = []

    for i in range(split_pos, len(rows), eval_step):
        cur_ret_idx = ret_idxs[i]
        # Strictly past rows whose 21-day target window ended on or before cur_ret_idx
        train_end = int(np.searchsorted(end_horizons, cur_ret_idx, side="right"))
        if train_end < 10:
            continue
        X_train = X_all[:train_end]
        y_train = y_all[:train_end]

        pipe = Pipeline(
            [
                ("scaler", StandardScaler()),
                ("ridge", Ridge(alpha=10.0)),
            ]
        )
        pipe.fit(X_train, y_train)
        pred_val = max(0.0, float(pipe.predict(X_all[i : i + 1])[0]))
        base_val = float(rows[i]["baseline_vol"])
        act_val = float(y_all[i])

        preds_model.append(pred_val)
        preds_baseline.append(base_val)
        actuals.append(act_val)
        test_series.append(
            {
                "date": rows[i]["date"],
                "actual_vol": round(act_val, 2),
                "predicted_vol": round(pred_val, 2),
                "baseline_vol": round(base_val, 2),
            }
        )

    model_mae = float(mean_absolute_error(actuals, preds_model))
    model_rmse = float(np.sqrt(mean_squared_error(actuals, preds_model)))
    base_mae = float(mean_absolute_error(actuals, preds_baseline))
    base_rmse = float(np.sqrt(mean_squared_error(actuals, preds_baseline)))

    beats_mae = model_mae < base_mae
    beats_rmse = model_rmse < base_rmse
    beats_baseline = bool(beats_mae and beats_rmse)

    if beats_baseline:
        comparison_verdict = (
            f"Ridge Regression beat the naive persistence baseline on both MAE "
            f"({model_mae:.2f}% vs {base_mae:.2f}%) and RMSE ({model_rmse:.2f}% vs {base_rmse:.2f}%)."
        )
    elif beats_mae or beats_rmse:
        comparison_verdict = (
            f"Mixed result: Ridge Regression did NOT beat the naive persistence baseline across both metrics "
            f"(Model MAE {model_mae:.2f}% / RMSE {model_rmse:.2f}% vs Baseline MAE {base_mae:.2f}% / RMSE {base_rmse:.2f}%)."
        )
    else:
        comparison_verdict = (
            f"Ridge Regression did NOT beat the naive persistence baseline "
            f"(Model MAE {model_mae:.2f}% / RMSE {model_rmse:.2f}% vs Baseline MAE {base_mae:.2f}% / RMSE {base_rmse:.2f}%). "
            f"Because volatility clusters tightly, last-month persistence is often difficult for linear models to outperform."
        )

    # Fit on all completed historical rows to report latest next-21-day estimate
    final_pipe = Pipeline([("scaler", StandardScaler()), ("ridge", Ridge(alpha=10.0))])
    final_pipe.fit(X_all, y_all)
    latest_feats = ds_obj["latest_features"]
    X_latest = np.array([[latest_feats[fn] for fn in feature_names]], dtype=float)
    latest_pred = max(0.0, float(final_pipe.predict(X_latest)[0]))

    return {
        "status": "ok",
        "symbol": symbol,
        "name": name,
        "category": category,
        "data_source": "real",
        "days_available": days_avail,
        "excluded": False,
        "model_name": "Ridge Regression (StandardScaler + Ridge alpha=10, Walk-Forward)",
        "baseline_name": "Naive Persistence (Next 21d Vol = Last 21d Vol)",
        "validation_method": "Chronological Expanding-Window Walk-Forward (shuffle=False, 21d non-overlap gap)",
        "train_period": {"start": rows[0]["date"], "end": rows[split_pos - 1]["date"], "initial_rows": int(split_pos)},
        "test_period": {"start": test_series[0]["date"], "end": test_series[-1]["date"], "test_rows": len(test_series)},
        "metrics": {
            "model_mae": round(model_mae, 2),
            "model_rmse": round(model_rmse, 2),
            "baseline_mae": round(base_mae, 2),
            "baseline_rmse": round(base_rmse, 2),
            "beats_baseline": beats_baseline,
            "beats_mae": beats_mae,
            "beats_rmse": beats_rmse,
        },
        "comparison_verdict": comparison_verdict,
        "latest_estimate": {
            "as_of_date": ds_obj["latest_date"],
            "current_21d_vol": round(latest_feats["vol_21"], 2),
            "predicted_next_21d_vol": round(latest_pred, 2),
        },
        "test_series": test_series,
        "educational_note": ML_EDUCATIONAL_NOTE,
    }


def run_all_assets_volatility_forecast(
    asset_records: List[Dict[str, Any]],
    horizon: int = 21,
) -> Dict[str, Any]:
    """Run walk-forward 21-day volatility forecast across all assets and summarize baseline comparisons."""
    results: List[Dict[str, Any]] = []
    evaluated_count = 0
    excluded_count = 0
    beat_baseline_count = 0
    beat_mae_count = 0

    for rec in asset_records:
        fc = run_volatility_forecast(
            symbol=rec["symbol"],
            name=rec["name"],
            category=rec["category"],
            data_source=rec.get("data_source", "synthetic"),
            dates=rec.get("dates") or [],
            prices=rec.get("prices") or [],
            trading_days_per_year=int(rec.get("trading_days_per_year") or 252),
            horizon=horizon,
        )
        status = fc.get("status")
        metrics = fc.get("metrics") or {}
        if status == "ok":
            evaluated_count += 1
            if metrics.get("beats_baseline"):
                beat_baseline_count += 1
            if metrics.get("beats_mae"):
                beat_mae_count += 1
        elif fc.get("excluded"):
            excluded_count += 1

        results.append(
            {
                "symbol": fc["symbol"],
                "name": fc["name"],
                "category": fc["category"],
                "data_source": fc["data_source"],
                "days_available": fc.get("days_available", len(rec.get("prices") or [])),
                "status": status,
                "excluded": fc.get("excluded", False),
                "train_rows": fc.get("train_period", {}).get("initial_rows", 0),
                "test_rows": fc.get("test_period", {}).get("test_rows", 0),
                "model_mae": metrics.get("model_mae"),
                "baseline_mae": metrics.get("baseline_mae"),
                "model_rmse": metrics.get("model_rmse"),
                "baseline_rmse": metrics.get("baseline_rmse"),
                "beats_baseline": bool(metrics.get("beats_baseline", False)),
                "beats_mae": bool(metrics.get("beats_mae", False)),
                "reason": fc.get("reason"),
            }
        )

    return {
        "status": "ok",
        "total_assets": len(asset_records),
        "evaluated_count": evaluated_count,
        "excluded_count": excluded_count,
        "beat_baseline_count": beat_baseline_count,
        "beat_mae_count": beat_mae_count,
        "assets": results,
        "educational_note": ML_EDUCATIONAL_NOTE,
    }
