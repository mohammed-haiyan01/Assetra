import os
import sys
import asyncio
import httpx
import pytest

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.main import app, on_startup
from app.seed_data import generate_historical_prices_for_asset, SEED_ASSETS
from app.services.quant_engine import compute_units_and_residual

on_startup()


def _req(method: str, path: str, **kwargs) -> httpx.Response:
    async def _do():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            return await ac.request(method, path, **kwargs)
    return asyncio.run(_do())


def test_1_all_six_asset_classes_individually():
    """Test 1: Every one of the 6 asset classes works end-to-end (explore, chart, metrics, simulate, unit rules)."""
    expected_categories = [
        ("Indian Stocks", "RELIANCE", False),
        ("US Stocks", "AAPL", True),
        ("Gold", "GOLD_SGB", True),
        ("Mutual Funds", "NIFTY50_INDEX", True),
        ("Forex", "USDINR", True),
        ("Cryptocurrencies", "BTC", True),
    ]

    for category, symbol, expected_fractional in expected_categories:
        r_list = _req("GET", "/api/assets", params={"category": category})
        assert r_list.status_code == 200
        assets = r_list.json()
        assert len(assets) >= 2, f"Expected >=2 assets in {category}"
        assert any(a["symbol"] == symbol for a in assets)

        r_det = _req("GET", f"/api/assets/{symbol}")
        assert r_det.status_code == 200
        det = r_det.json()
        assert det["data_source"] in ("real", "synthetic")
        assert det["allow_fractional"] is expected_fractional
        assert len(det["historical_prices"]) >= 200
        assert det["historical_prices"][0]["data_source"] in ("real", "synthetic")

        r_arisk = _req("GET", f"/api/risk/analyze-asset/{symbol}")
        assert r_arisk.status_code == 200
        assert r_arisk.json()["metrics"]["volatility"] > 0

        r_sim = _req(
            "POST",
            "/api/simulations",
            json={
                "name": f"Pytest Single {category}",
                "initial_amount": 10000.0,
                "currency": "INR",
                "items": [{"symbol": symbol, "weight_pct": 100.0}],
            },
        )
        assert r_sim.status_code == 200, r_sim.text
        sim = r_sim.json()
        item = sim["allocations"][0]
        if not expected_fractional:
            assert float(item["units"]).is_integer(), f"{symbol} should use whole units"
        else:
            assert item["units"] > 0

        _req("DELETE", f"/api/simulations/{sim['id']}")


def test_2_mixed_multi_asset_portfolio():
    """Test 2: Mixed multi-asset portfolio spanning all 6 asset classes, FX conversion, and exact P&L."""
    items = [
        {"symbol": "RELIANCE", "weight_pct": 20.0},
        {"symbol": "AAPL", "weight_pct": 20.0},
        {"symbol": "GOLD_SGB", "weight_pct": 15.0},
        {"symbol": "NIFTY50_INDEX", "weight_pct": 20.0},
        {"symbol": "USDINR", "weight_pct": 15.0},
        {"symbol": "BTC", "weight_pct": 10.0},
    ]
    r = _req(
        "POST",
        "/api/simulations",
        json={
            "name": "Pytest 6-Class Mixed Portfolio",
            "initial_amount": 100000.0,
            "currency": "INR",
            "items": items,
        },
    )
    assert r.status_code == 200, r.text
    data = r.json()

    assert len(data["allocations"]) == 6
    assert len(data["category_breakdown"]) == 6
    assert data["metrics"]["total_value"] > 0
    assert data["metrics"]["diversification_score"] > 80

    sum_item_vals = round(sum(a["simulated_current_value"] for a in data["allocations"]), 2)
    assert abs(sum_item_vals - data["metrics"]["total_value"]) <= 0.1

    _req("DELETE", f"/api/simulations/{data['id']}")


def test_3_allocation_changes_and_validation():
    """Test 3: Allocation changes trigger recalculation; invalid totals (<> 100%) are rejected."""
    r_bad = _req(
        "POST",
        "/api/simulations",
        json={
            "name": "Invalid Weights",
            "initial_amount": 50000.0,
            "currency": "INR",
            "items": [{"symbol": "RELIANCE", "weight_pct": 40.0}, {"symbol": "BTC", "weight_pct": 20.0}],
        },
    )
    assert r_bad.status_code == 400

    r1 = _req(
        "POST",
        "/api/simulations",
        json={
            "name": "Alloc Low Risk",
            "initial_amount": 50000.0,
            "currency": "INR",
            "items": [{"symbol": "GOLD_SGB", "weight_pct": 80.0}, {"symbol": "RELIANCE", "weight_pct": 20.0}],
        },
    )
    assert r1.status_code == 200
    s1 = r1.json()

    r2 = _req(
        "POST",
        "/api/simulations",
        json={
            "name": "Alloc High Risk",
            "initial_amount": 50000.0,
            "currency": "INR",
            "items": [{"symbol": "GOLD_SGB", "weight_pct": 20.0}, {"symbol": "BTC", "weight_pct": 80.0}],
        },
    )
    assert r2.status_code == 200
    s2 = r2.json()

    assert s2["metrics"]["annualized_volatility"] > s1["metrics"]["annualized_volatility"]

    _req("DELETE", f"/api/simulations/{s1['id']}")
    _req("DELETE", f"/api/simulations/{s2['id']}")


def test_4_save_and_load_portfolio_sqlite():
    """Test 4: Saving, listing, loading by ID, and deleting a multi-asset portfolio in SQLite."""
    payload = {
        "name": "Pytest Persist Check",
        "initial_amount": 75000.0,
        "currency": "INR",
        "items": [
            {"symbol": "TCS", "weight_pct": 40.0},
            {"symbol": "NVDA", "weight_pct": 30.0},
            {"symbol": "ETH", "weight_pct": 30.0},
        ],
    }
    r_create = _req("POST", "/api/simulations", json=payload)
    assert r_create.status_code == 200
    created_id = r_create.json()["id"]

    r_list = _req("GET", "/api/simulations")
    assert r_list.status_code == 200
    assert any(p["id"] == created_id for p in r_list.json())

    r_get = _req("GET", f"/api/simulations/{created_id}")
    assert r_get.status_code == 200
    loaded = r_get.json()
    assert loaded["name"] == "Pytest Persist Check"
    assert loaded["initial_amount"] == 75000.0
    assert len(loaded["allocations"]) == 3

    r_del = _req("DELETE", f"/api/simulations/{created_id}")
    assert r_del.status_code == 200

    r_missing = _req("GET", f"/api/simulations/{created_id}")
    assert r_missing.status_code == 404


def test_5_risk_analysis_multi_asset():
    """Test 5: Risk analysis on a mixed multi-asset portfolio (VaR, HHI, Correlation Matrix, Risk Share)."""
    r = _req(
        "POST",
        "/api/risk/analyze-portfolio",
        json={
            "initial_amount": 100000.0,
            "currency": "INR",
            "items": [
                {"symbol": "INFY", "weight_pct": 25.0},
                {"symbol": "MSFT", "weight_pct": 25.0},
                {"symbol": "GOLD_BEES", "weight_pct": 20.0},
                {"symbol": "PARAG_PARIKH_FLEXI", "weight_pct": 15.0},
                {"symbol": "EURINR", "weight_pct": 10.0},
                {"symbol": "SOL", "weight_pct": 5.0},
            ],
        },
    )
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["metrics"]["annualized_volatility"] > 0
    assert data["var_95_amount"] > 0
    assert len(data["correlation_matrix"]["symbols"]) == 6
    assert len(data["correlation_matrix"]["matrix"]) == 6
    assert len(data["asset_contributions"]) == 6
    contrib_sum = sum(c["risk_contribution_pct"] for c in data["asset_contributions"])
    assert abs(contrib_sum - 100.0) < 1.0


def test_6_scenario_comparison_across_classes():
    """Test 6: Scenario comparison across different asset classes & presets."""
    r_presets = _req("GET", "/api/scenarios/presets")
    assert r_presets.status_code == 200
    presets = r_presets.json()
    assert len(presets) >= 2

    p = presets[0]
    r_cmp = _req(
        "POST",
        "/api/scenarios/compare",
        json={
            "title": p["title"],
            "portfolio_a_name": p["portfolio_a"]["name"],
            "portfolio_a_amount": p["portfolio_a"]["amount"],
            "portfolio_a_items": p["portfolio_a"]["items"],
            "portfolio_b_name": p["portfolio_b"]["name"],
            "portfolio_b_amount": p["portfolio_b"]["amount"],
            "portfolio_b_items": p["portfolio_b"]["items"],
        },
    )
    assert r_cmp.status_code == 200, r_cmp.text
    cmp_data = r_cmp.json()
    assert len(cmp_data["metric_comparisons"]) == 5
    assert len(cmp_data["performance_overlay"]) >= 30


def test_synthetic_fallback_and_unit_rules():
    """Verify synthetic series generator labels data_source='synthetic' and whole vs fractional rules."""
    syn_hist = generate_historical_prices_for_asset(SEED_ASSETS[0])
    assert len(syn_hist) == 252
    assert all(pt["data_source"] == "synthetic" for pt in syn_hist)

    whole_res = compute_units_and_residual(10000.0, 1349.10, allow_fractional=False)
    assert whole_res["units"] == 7.0
    assert whole_res["cash_residual"] > 0

    frac_res = compute_units_and_residual(10000.0, 5000000.0, allow_fractional=True)
    assert abs(frac_res["units"] - 0.002) < 1e-6
    assert frac_res["cash_residual"] == 0.0


def test_gold_sgb_benchmark_label_and_derivation_note():
    """Verify GOLD_SGB is named 'Gold 24K (benchmark)' and notes gold price × USD/INR derivation."""
    r = _req("GET", "/api/assets/GOLD_SGB")
    assert r.status_code == 200
    g = r.json()
    assert g["name"] == "Gold 24K (benchmark)"
    assert "gold price" in g["description"].lower() and "usd/inr" in g["description"].lower()


def test_usd_base_currency_simulation_and_risk():
    """Verify USD base currency works end-to-end across mixed USD + INR assets."""
    items = [
        {"symbol": "RELIANCE", "weight_pct": 25.0},
        {"symbol": "AAPL", "weight_pct": 25.0},
        {"symbol": "GOLD_SGB", "weight_pct": 25.0},
        {"symbol": "BTC", "weight_pct": 25.0},
    ]
    r_sim = _req(
        "POST",
        "/api/simulations",
        json={
            "name": "Pytest USD Base Portfolio",
            "initial_amount": 10000.0,
            "currency": "USD",
            "items": items,
        },
    )
    assert r_sim.status_code == 200, r_sim.text
    sim = r_sim.json()
    assert sim["currency"] == "USD"
    assert sim["metrics"]["total_value"] > 0

    # Verify INR asset converted to USD (RELIANCE price_in_base should be << native INR price)
    rel_item = next(a for a in sim["allocations"] if a["symbol"] == "RELIANCE")
    assert rel_item["price_in_base"] < rel_item["native_price"] / 50.0
    # Verify USD asset stays in USD (AAPL price_in_base == native_price)
    aapl_item = next(a for a in sim["allocations"] if a["symbol"] == "AAPL")
    assert abs(aapl_item["price_in_base"] - aapl_item["native_price"]) < 0.01

    r_risk = _req(
        "POST",
        "/api/risk/analyze-portfolio",
        json={"initial_amount": 10000.0, "currency": "USD", "items": items},
    )
    assert r_risk.status_code == 200, r_risk.text
    assert r_risk.json()["metrics"]["annualized_volatility"] > 0

    _req("DELETE", f"/api/simulations/{sim['id']}")


def test_coingecko_fallback_when_yfinance_fails(monkeypatch):
    """Force yfinance to fail for BTC and verify CoinGecko fallback returns real BTC series."""
    from app.services import market_data_fetcher as mdf

    def _fail_yf(*args, **kwargs):
        raise RuntimeError("Forced yfinance failure for CoinGecko fallback test")

    monkeypatch.setattr(mdf, "_fetch_yfinance_series", _fail_yf)
    res = mdf.fetch_real_asset_history("BTC")
    assert res is not None, "Expected CoinGecko fallback to return real BTC data"
    records, provider = res
    assert "CoinGecko" in provider
    assert len(records) >= 30
    assert all(pt["data_source"] == "real" for pt in records)


def test_market_overview_honest_notice_and_no_hardcoded_sentiment():
    """Market overview reports real historical series, no hardcoded 62 sentiment, and no dead Gemini hook."""
    from app.services import plan_engine

    r = _req("GET", "/api/market/overview")
    assert r.status_code == 200
    body = r.json()
    assert "real historical series" in body["data_notice"]
    assert "live market series" not in body["data_notice"].lower()
    assert "market_sentiment_index" not in body
    assert not hasattr(plan_engine, "_maybe_rephrase_reason_with_llm")

