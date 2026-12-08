import os
import sys
import math
import asyncio
import httpx

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.config.plan_rules import (
    CRYPTO_MAX_PCT_BY_RISK,
    EQUITY_CATEGORIES,
    SINGLE_ASSET_CAP_PCT,
    TARGET_ALLOCATION_RULES,
)
from app.database import SessionLocal
from app.main import app, on_startup
from app.models import Asset
from app.services.plan_engine import generate_personalized_plan

on_startup()


def _req(method: str, path: str, **kwargs) -> httpx.Response:
    async def _do():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            return await ac.request(method, path, **kwargs)

    return asyncio.run(_do())


def test_01_input_validation_rules():
    """Validate amount >= ₹1,000, risk in Low/Moderate/High, and years in 1..10."""
    assert _req("POST", "/api/plans/generate", json={"amount_inr": 999, "risk_level": "Moderate", "years": 3}).status_code == 400
    assert _req("POST", "/api/plans/generate", json={"amount_inr": 20000, "risk_level": "Extreme", "years": 3}).status_code == 400
    assert _req("POST", "/api/plans/generate", json={"amount_inr": 20000, "risk_level": "Moderate", "years": 0}).status_code == 400
    assert _req("POST", "/api/plans/generate", json={"amount_inr": 20000, "risk_level": "Moderate", "years": 11}).status_code == 400


def test_02_allocations_sum_100_amounts_match_and_caps_respected():
    """Weights sum to 100%, rupee amounts sum to input, 35% cap, crypto cap, and no Forex by default."""
    for amount in (1000, 20000, 100000):
        for years in (1, 3, 5, 10):
            for risk in ("Low", "Moderate", "High"):
                r = _req(
                    "POST",
                    "/api/plans/generate",
                    json={"amount_inr": amount, "risk_level": risk, "years": years},
                )
                assert r.status_code == 200
                plan = r.json()["plan"]
                holdings = plan["holdings"]

                assert round(sum(h["weight_pct"] for h in holdings), 2) == 100.0
                assert round(sum(h["allocated_amount"] for h in holdings), 2) == float(amount)
                assert max(h["weight_pct"] for h in holdings) <= SINGLE_ASSET_CAP_PCT
                assert all(h["category"] != "Forex" for h in holdings)
                assert all(h["data_source"] == "real" for h in holdings)

                crypto_pct = sum(h["weight_pct"] for h in holdings if h["category"] == "Cryptocurrencies")
                assert crypto_pct <= CRYPTO_MAX_PCT_BY_RISK[risk]


def test_03_volatility_ordering_and_horizon_monotonicity():
    """Low vol <= Moderate vol <= High vol; shorter period never has more equity or crypto."""
    # Check editable rule table directly across buckets
    for risk in ("Low", "Moderate", "High"):
        s_eq = sum(TARGET_ALLOCATION_RULES[risk]["short"].get(c, 0.0) for c in EQUITY_CATEGORIES)
        m_eq = sum(TARGET_ALLOCATION_RULES[risk]["medium"].get(c, 0.0) for c in EQUITY_CATEGORIES)
        l_eq = sum(TARGET_ALLOCATION_RULES[risk]["long"].get(c, 0.0) for c in EQUITY_CATEGORIES)
        assert s_eq <= m_eq <= l_eq

        s_cr = TARGET_ALLOCATION_RULES[risk]["short"].get("Cryptocurrencies", 0.0)
        m_cr = TARGET_ALLOCATION_RULES[risk]["medium"].get("Cryptocurrencies", 0.0)
        l_cr = TARGET_ALLOCATION_RULES[risk]["long"].get("Cryptocurrencies", 0.0)
        assert s_cr <= m_cr <= l_cr

    db = SessionLocal()
    try:
        for amount in (1000, 20000, 100000):
            for years in (1, 3, 5, 10):
                p_low = generate_personalized_plan(db, amount, "Low", years)
                p_mod = generate_personalized_plan(db, amount, "Moderate", years)
                p_high = generate_personalized_plan(db, amount, "High", years)
                assert (
                    p_low["metrics"]["annualized_volatility"]
                    <= p_mod["metrics"]["annualized_volatility"]
                    <= p_high["metrics"]["annualized_volatility"]
                )

            for risk in ("Low", "Moderate", "High"):
                plans_by_yr = {y: generate_personalized_plan(db, amount, risk, y) for y in (1, 3, 7)}
                eq_by_yr = {
                    y: round(
                        sum(h["weight_pct"] for h in plans_by_yr[y]["holdings"] if h["category"] in EQUITY_CATEGORIES),
                        2,
                    )
                    for y in (1, 3, 7)
                }
                cr_by_yr = {
                    y: round(
                        sum(h["weight_pct"] for h in plans_by_yr[y]["holdings"] if h["category"] == "Cryptocurrencies"),
                        2,
                    )
                    for y in (1, 3, 7)
                }
                assert eq_by_yr[1] <= eq_by_yr[3] <= eq_by_yr[7]
                assert cr_by_yr[1] <= cr_by_yr[3] <= cr_by_yr[7]
    finally:
        db.close()


def test_04_whole_shares_leftover_cash_and_small_amount_preference():
    """Verify whole-share units & leftover cash match math and ₹1,000 shifts unaffordable Indian stock slice to funds/ETFs."""
    r_20k = _req("POST", "/api/plans/generate", json={"amount_inr": 20000, "risk_level": "Moderate", "years": 3})
    assert r_20k.status_code == 200
    plan_20k = r_20k.json()["plan"]

    for h in plan_20k["holdings"]:
        if not h["allow_fractional"]:
            expected_units = math.floor(h["allocated_amount"] / h["price_in_inr"]) if h["allocated_amount"] >= h["price_in_inr"] else 0
            expected_cash = round(h["allocated_amount"] - expected_units * h["price_in_inr"], 2)
            assert h["units"] == expected_units
            assert h["cash_residual"] == expected_cash
        else:
            assert h["cash_residual"] == 0.0

    # Small amount ₹1,000: Indian stock allocation cannot afford a whole share -> prefers funds/ETFs
    r_1k = _req("POST", "/api/plans/generate", json={"amount_inr": 1000, "risk_level": "Moderate", "years": 3})
    assert r_1k.status_code == 200
    plan_1k = r_1k.json()["plan"]
    assert not any(h["category"] == "Indian Stocks" for h in plan_1k["holdings"])
    assert plan_1k["total_invested_in_units_inr"] > 700.0


def test_05_reasons_match_metrics_outcome_order_seed_and_safe_language():
    """Reasons cite exact numeric metrics; p10<=p50<=p90 is seed-reproducible; forbidden words absent."""
    r1 = _req("POST", "/api/plans/generate", json={"amount_inr": 20000, "risk_level": "Moderate", "years": 3, "seed": 77})
    r2 = _req("POST", "/api/plans/generate", json={"amount_inr": 20000, "risk_level": "Moderate", "years": 3, "seed": 77})
    assert r1.status_code == 200 and r2.status_code == 200
    p1, p2 = r1.json()["plan"], r2.json()["plan"]

    # Seed reproducibility
    assert p1["outcome_range"] == p2["outcome_range"]
    o = p1["outcome_range"]
    assert o["p10"] <= o["p50"] <= o["p90"]
    assert "hypothetical, not guaranteed" in o["label"].lower()

    # Check reasons cite real metrics & data provenance
    for h in p1["holdings"]:
        reason = h["reason"]
        assert f"{h['volatility_1y']:.2f}%" in reason
        assert f"{h['max_drawdown']:.2f}%" in reason
        assert f"{h['plan_correlation']:.2f}" in reason
        assert str(h["days_available"]) in reason
        assert h["source_provider"] in reason
        assert "you may want to consider" in reason.lower()

    # Safety language audit on serialized plan
    full_blob = str(p1).lower()
    assert "maximum profit" not in full_blob
    assert "expected profit" not in full_blob
    # 'guaranteed' only appears inside 'not guaranteed'
    cleaned_blob = full_blob.replace("not guaranteed", "")
    assert "guaranteed" not in cleaned_blob
    assert "sebi-registered" in p1["disclaimer"].lower()


def test_06_remove_swap_add_recalculation_and_sqlite_save_load_delete():
    """Remove redistributes within 35% cap; Swap replaces asset & updates metrics; SQLite save/load/delete works."""
    r_gen = _req("POST", "/api/plans/generate", json={"amount_inr": 20000, "risk_level": "Moderate", "years": 3})
    orig = r_gen.json()["plan"]
    items = [{"symbol": h["symbol"], "weight_pct": h["weight_pct"]} for h in orig["holdings"]]

    # Remove last holding (e.g. BTC) -> still sums to 100%, respects 35% cap, risk score updates
    to_remove = orig["holdings"][-1]["symbol"]
    r_rem = _req(
        "POST",
        "/api/plans/recalculate",
        json={
            "amount_inr": 20000,
            "risk_level": "Moderate",
            "years": 3,
            "items": items,
            "action": "remove",
            "target_symbol": to_remove,
        },
    )
    assert r_rem.status_code == 200
    after_rem = r_rem.json()["plan"]
    assert all(h["symbol"] != to_remove for h in after_rem["holdings"])
    assert round(sum(h["weight_pct"] for h in after_rem["holdings"]), 2) == 100.0
    assert max(h["weight_pct"] for h in after_rem["holdings"]) <= SINGLE_ASSET_CAP_PCT

    # Swap first equity holding to manual Forex or another stock (e.g., USDINR)
    swap_target = after_rem["holdings"][-1]["symbol"]
    replacement = "USDINR" if swap_target != "USDINR" else "TCS"
    r_swap = _req(
        "POST",
        "/api/plans/recalculate",
        json={
            "amount_inr": 20000,
            "risk_level": "Moderate",
            "years": 3,
            "items": [{"symbol": h["symbol"], "weight_pct": h["weight_pct"]} for h in after_rem["holdings"]],
            "action": "swap",
            "target_symbol": swap_target,
            "replacement_symbol": replacement,
        },
    )
    assert r_swap.status_code == 200
    after_swap = r_swap.json()["plan"]
    assert any(h["symbol"] == replacement for h in after_swap["holdings"])
    assert round(sum(h["weight_pct"] for h in after_swap["holdings"]), 2) == 100.0

    # Save -> Get -> Delete in SQLite
    r_save = _req(
        "POST",
        "/api/plans",
        json={
            "name": "Pytest E2E Saved Plan",
            "amount_inr": 20000,
            "risk_level": "Moderate",
            "years": 3,
            "original_plan": orig,
            "edited_plan": after_swap,
        },
    )
    assert r_save.status_code == 200
    plan_id = r_save.json()["id"]

    r_get = _req("GET", f"/api/plans/{plan_id}")
    assert r_get.status_code == 200
    assert r_get.json()["edited_plan"]["holdings"] == after_swap["holdings"]

    r_del = _req("DELETE", f"/api/plans/{plan_id}")
    assert r_del.status_code == 200
    assert _req("GET", f"/api/plans/{plan_id}").status_code == 404


def test_07_synthetic_assets_excluded_from_plan_and_manual_add():
    """An asset marked synthetic must be excluded from plan generation and rejected on recalculate."""
    db = SessionLocal()
    try:
        asset = db.query(Asset).filter(Asset.symbol == "SOL").first()
        orig_src = asset.data_source
        asset.data_source = "synthetic"
        db.commit()

        plan = generate_personalized_plan(db, 50000, "High", 8)
        assert all(h["symbol"] != "SOL" for h in plan["holdings"])
        assert "SOL" in plan["excluded_synthetic_assets"]

        r_bad = _req(
            "POST",
            "/api/plans/recalculate",
            json={
                "amount_inr": 50000,
                "risk_level": "High",
                "years": 8,
                "items": [{"symbol": h["symbol"], "weight_pct": h["weight_pct"]} for h in plan["holdings"]],
                "action": "add",
                "replacement_symbol": "SOL",
                "replacement_weight_pct": 5.0,
            },
        )
        assert r_bad.status_code == 400
    finally:
        asset = db.query(Asset).filter(Asset.symbol == "SOL").first()
        asset.data_source = orig_src
        db.commit()
        db.close()
