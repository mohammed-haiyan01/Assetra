import os
import sys
import math
import asyncio
import numpy as np
import httpx

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.main import app, on_startup
from app.services.ml_engine import (
    ML_EDUCATIONAL_NOTE,
    build_volatility_dataset,
    extract_asset_cluster_features,
    run_all_assets_volatility_forecast,
    run_asset_risk_clustering,
    run_volatility_forecast,
)

on_startup()


def _req(method: str, path: str, **kwargs) -> httpx.Response:
    async def _do():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            return await ac.request(method, path, **kwargs)

    return asyncio.run(_do())


def test_01_ml_features_on_handmade_data():
    """Verify max drawdown, calendar scaling (252 vs 365), and Nifty correlation on small hand-made series."""
    dates = [f"2026-01-{i:02d}" for i in range(1, 5)]
    prices = [100.0, 120.0, 90.0, 110.0]

    feat_252 = extract_asset_cluster_features(
        symbol="TEST_EQ",
        name="Test Equity",
        category="Indian Stocks",
        data_source="real",
        dates=dates,
        prices=prices,
        trading_days_per_year=252,
        nifty_dates=dates,
        nifty_prices=prices,
    )
    assert feat_252["max_drawdown"] == -25.0
    assert feat_252["nifty_correlation"] == 1.0

    feat_365 = extract_asset_cluster_features(
        symbol="TEST_CRYPTO",
        name="Test Crypto",
        category="Cryptocurrencies",
        data_source="real",
        dates=dates,
        prices=prices,
        trading_days_per_year=365,
        nifty_dates=dates,
        nifty_prices=prices,
    )
    expected_ratio = math.sqrt(365.0 / 252.0)
    assert abs((feat_365["annualized_volatility"] / feat_252["annualized_volatility"]) - expected_ratio) < 0.01


def test_02_kmeans_clusters_labelled_by_volatility_and_synthetic_excluded():
    """Verify synthetic exclusion, silhouette scores for k=2..6, and Lower < Moderate < Higher risk labels."""
    rng = np.random.default_rng(42)
    n_days = 150
    dates = [f"2026-01-{(i % 28) + 1:02d}" for i in range(n_days)]
    # Ensure monotonic unique date labels for alignment
    from datetime import datetime, timedelta
    base = datetime(2026, 1, 1)
    dates = [(base + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(n_days)]

    def _make_series(daily_mu: float, daily_sig: float) -> list[float]:
        rets = rng.normal(daily_mu, daily_sig, n_days - 1)
        p = [100.0]
        for r in rets:
            p.append(p[-1] * (1.0 + max(-0.5, float(r))))
        return p

    nifty_prices = _make_series(0.0005, 0.009)
    records = [
        # 3 Low volatility assets (~5% ann vol)
        {"symbol": "LOW1", "name": "Low 1", "category": "Forex", "data_source": "real", "trading_days_per_year": 260, "dates": dates, "prices": _make_series(0.0001, 0.003)},
        {"symbol": "LOW2", "name": "Low 2", "category": "Gold", "data_source": "real", "trading_days_per_year": 252, "dates": dates, "prices": _make_series(0.0002, 0.0035)},
        {"symbol": "LOW3", "name": "Low 3", "category": "Forex", "data_source": "real", "trading_days_per_year": 260, "dates": dates, "prices": _make_series(0.0001, 0.004)},
        # 3 Moderate volatility assets (~18% ann vol)
        {"symbol": "MOD1", "name": "Mod 1", "category": "Indian Stocks", "data_source": "real", "trading_days_per_year": 252, "dates": dates, "prices": _make_series(0.0006, 0.011)},
        {"symbol": "MOD2", "name": "Mod 2", "category": "Mutual Funds", "data_source": "real", "trading_days_per_year": 252, "dates": dates, "prices": nifty_prices},
        {"symbol": "MOD3", "name": "Mod 3", "category": "US Stocks", "data_source": "real", "trading_days_per_year": 252, "dates": dates, "prices": _make_series(0.0007, 0.012)},
        # 3 High volatility assets (~60% ann vol)
        {"symbol": "HIGH1", "name": "High 1", "category": "Cryptocurrencies", "data_source": "real", "trading_days_per_year": 365, "dates": dates, "prices": _make_series(0.001, 0.032)},
        {"symbol": "HIGH2", "name": "High 2", "category": "Cryptocurrencies", "data_source": "real", "trading_days_per_year": 365, "dates": dates, "prices": _make_series(-0.0005, 0.035)},
        {"symbol": "HIGH3", "name": "High 3", "category": "Cryptocurrencies", "data_source": "real", "trading_days_per_year": 365, "dates": dates, "prices": _make_series(0.0012, 0.038)},
        # 1 Synthetic asset that MUST be excluded from training
        {"symbol": "SYNTH1", "name": "Synthetic Excluded", "category": "Gold", "data_source": "synthetic", "trading_days_per_year": 252, "dates": dates, "prices": _make_series(0.001, 0.01)},
    ]

    res = run_asset_risk_clustering(records, nifty_dates=dates, nifty_prices=nifty_prices)
    assert res["status"] == "ok"
    assert res["included_count"] == 9
    assert res["excluded_count"] == 1
    assert res["excluded_assets"][0]["symbol"] == "SYNTH1"
    assert [s["k"] for s in res["silhouette_scores"]] == [2, 3, 4, 5, 6]
    assert res["chosen_k"] == 3
    assert [c["label"] for c in res["clusters"]] == ["Lower risk", "Moderate risk", "Higher risk"]
    assert res["clusters"][0]["avg_volatility"] < res["clusters"][1]["avg_volatility"] < res["clusters"][2]["avg_volatility"]


def test_03_volatility_forecast_chronological_split_baseline_and_shape():
    """Verify chronological walk-forward split (no future leak), exact naive baseline, and output shapes."""
    from datetime import datetime, timedelta
    rng = np.random.default_rng(7)
    n_days = 240
    base = datetime(2025, 6, 1)
    dates = [(base + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(n_days)]

    prices = [100.0]
    for i in range(n_days - 1):
        sig = 0.008 if i < 150 else 0.022
        r = float(rng.normal(0.0003, sig))
        prices.append(prices[-1] * (1.0 + r))

    ds = build_volatility_dataset(dates, prices, trading_days_per_year=252, horizon=21)
    rows = ds["rows"]
    assert len(rows) == (n_days - 1) - 126 - 21 + 1
    # Check chronological ordering & naive baseline == last 21d vol
    for idx in range(len(rows) - 1):
        assert rows[idx]["date"] < rows[idx + 1]["date"]
        assert rows[idx]["baseline_vol"] == rows[idx]["features"]["vol_21"]

    fc = run_volatility_forecast(
        symbol="HANDMADE",
        name="Handmade Stock",
        category="Indian Stocks",
        data_source="real",
        dates=dates,
        prices=prices,
        trading_days_per_year=252,
        horizon=21,
    )
    assert fc["status"] == "ok"
    assert fc["train_period"]["end"] < fc["test_period"]["start"]
    assert len(fc["test_series"]) == fc["test_period"]["test_rows"]

    # Hand-verify baseline MAE & RMSE against returned test_series
    errs_base = [pt["actual_vol"] - pt["baseline_vol"] for pt in fc["test_series"]]
    manual_base_mae = round(sum(abs(e) for e in errs_base) / len(errs_base), 2)
    manual_base_rmse = round(math.sqrt(sum(e * e for e in errs_base) / len(errs_base)), 2)
    assert abs(fc["metrics"]["baseline_mae"] - manual_base_mae) <= 0.02
    assert abs(fc["metrics"]["baseline_rmse"] - manual_base_rmse) <= 0.02

    # Synthetic data rejection check
    fc_synth = run_volatility_forecast(
        symbol="SYNTH",
        name="Synthetic Asset",
        category="Gold",
        data_source="synthetic",
        dates=dates,
        prices=prices,
    )
    assert fc_synth["status"] == "excluded_synthetic"
    assert fc_synth["excluded"] is True


def test_04_ml_endpoints_on_live_db():
    """Verify /api/ml/risk-clusters and /api/ml/volatility-forecast endpoints work on SQLite DB."""
    r_clust = _req("GET", "/api/ml/risk-clusters")
    assert r_clust.status_code == 200
    c_body = r_clust.json()
    assert c_body["educational_note"] == ML_EDUCATIONAL_NOTE
    assert c_body["status"] == "ok"
    assert c_body["chosen_k"] == 3
    assert [s["k"] for s in c_body["silhouette_scores"]] == [2, 3, 4, 5, 6]
    assert c_body["clusters"][0]["avg_volatility"] <= c_body["clusters"][1]["avg_volatility"] <= c_body["clusters"][2]["avg_volatility"]

    r_fc = _req("GET", "/api/ml/volatility-forecast", params={"symbol": "RELIANCE"})
    assert r_fc.status_code == 200
    f_body = r_fc.json()
    assert f_body["status"] == "ok"
    assert len(f_body["test_series"]) > 10
    print(
        f"\n[LIVE DB ML VERIFY] RELIANCE Forecast -> "
        f"Model MAE={f_body['metrics']['model_mae']}% RMSE={f_body['metrics']['model_rmse']}% | "
        f"Baseline MAE={f_body['metrics']['baseline_mae']}% RMSE={f_body['metrics']['baseline_rmse']}% | "
        f"beats_baseline={f_body['metrics']['beats_baseline']}"
    )


def test_05_all_18_assets_forecast_summary_and_5y_history():
    """Verify 18-asset summary endpoint, 5y history day counts, beat-baseline counts, and synthetic exclusion."""
    from datetime import datetime, timedelta
    rng = np.random.default_rng(12)
    n_days = 240
    base = datetime(2025, 6, 1)
    dates = [(base + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(n_days)]
    p = [100.0]
    for _ in range(n_days - 1):
        p.append(p[-1] * (1.0 + float(rng.normal(0.0003, 0.01))))

    synth_mix = run_all_assets_volatility_forecast(
        [
            {"symbol": "R1", "name": "Real 1", "category": "Indian Stocks", "data_source": "real", "trading_days_per_year": 252, "dates": dates, "prices": p},
            {"symbol": "S1", "name": "Synth 1", "category": "Gold", "data_source": "synthetic", "trading_days_per_year": 252, "dates": dates, "prices": p},
        ]
    )
    assert synth_mix["total_assets"] == 2
    assert synth_mix["evaluated_count"] == 1
    assert synth_mix["excluded_count"] == 1
    assert synth_mix["assets"][0]["days_available"] == n_days
    assert synth_mix["assets"][1]["excluded"] is True

    # Live 18-asset endpoint verification
    r_all = _req("GET", "/api/ml/volatility-forecast-all")
    assert r_all.status_code == 200
    body = r_all.json()
    assert body["total_assets"] == 18
    assert len(body["assets"]) == 18
    assert body["evaluated_count"] >= 15

    # Confirm 5-year history (>1000 days) is loaded on real equities/crypto
    by_sym = {row["symbol"]: row for row in body["assets"]}
    assert by_sym["RELIANCE"]["days_available"] > 1000
    assert by_sym["BTC"]["days_available"] > 1500

    expected_beat = sum(1 for r in body["assets"] if r["status"] == "ok" and r["beats_baseline"])
    assert body["beat_baseline_count"] == expected_beat
    print(
        f"\n[LIVE DB 18-ASSET SUMMARY] Beat Baseline: {body['beat_baseline_count']} / {body['evaluated_count']} "
        f"(excluded: {body['excluded_count']})"
    )
