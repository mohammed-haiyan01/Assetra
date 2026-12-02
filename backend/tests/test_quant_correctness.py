import os
import sys
import math
import asyncio
import numpy as np
import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.database import Base
from app.main import app, on_startup
from app.models import Asset, HistoricalPrice
from app.routers.risk import get_asset_prices_data
from app.services.quant_engine import (
    compute_asset_metrics,
    compute_units_and_residual,
    compute_portfolio_simulation,
)

on_startup()


def _req(method: str, path: str, **kwargs) -> httpx.Response:
    async def _do():
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            return await ac.request(method, path, **kwargs)
    return asyncio.run(_do())


def test_01_units_and_leftover_cash():
    """₹10,000 at ₹300 -> 33 whole units + ₹100 leftover (Indian stock); 33.3333... units (fractional)."""
    whole = compute_units_and_residual(10000.0, 300.0, allow_fractional=False)
    assert whole["units"] == 33.0
    assert whole["cash_residual"] == 100.0

    frac = compute_units_and_residual(10000.0, 300.0, allow_fractional=True)
    assert round(frac["units"], 2) == 33.33
    assert math.isclose(frac["units"], 10000.0 / 300.0, rel_tol=1e-9)
    assert frac["cash_residual"] == 0.0


def test_02_profit_and_loss():
    """Buy at 100, price goes to 110 -> P&L is +10% (+₹1,000 on ₹10,000)."""
    dates = ["2026-01-01", "2026-01-02"]
    prices = np.array([[100.0], [110.0]])
    sim = compute_portfolio_simulation(
        dates=dates,
        symbols=["TEST"],
        prices_matrix=prices,
        weights_dict={"TEST": 100.0},
        initial_amount=10000.0,
        allow_fractional_map={"TEST": True},
    )
    assert sim["metrics"]["total_value"] == 11000.0
    assert sim["metrics"]["total_pnl_amount"] == 1000.0
    assert sim["metrics"]["total_pnl_pct"] == 10.0


def test_03_volatility_constant_and_manual_calendar_scaling():
    """Constant price has volatility 0; known daily returns (+2%, -2%) match manual sqrt(252) and sqrt(365)."""
    const_metrics = compute_asset_metrics([100.0, 100.0, 100.0, 100.0, 100.0])
    assert const_metrics["volatility"] == 0.0

    # Prices: 100 -> 102 (+0.02) -> 99.96 (-0.02)
    # Sample std(ddof=1) of [0.02, -0.02] = sqrt((0.0004 + 0.0004) / 1) = sqrt(0.0008) = 0.0282842712474619
    known_prices = [100.0, 102.0, 99.96]
    expected_daily_std = math.sqrt(0.0008)
    expected_stock_vol = round(expected_daily_std * math.sqrt(252) * 100.0, 2)   # 44.90
    expected_crypto_vol = round(expected_daily_std * math.sqrt(365) * 100.0, 2)  # 54.04

    stock_metrics = compute_asset_metrics(known_prices, trading_days_per_year=252)
    crypto_metrics = compute_asset_metrics(known_prices, trading_days_per_year=365)

    assert stock_metrics["volatility"] == expected_stock_vol
    assert crypto_metrics["volatility"] == expected_crypto_vol


def test_04_max_drawdown():
    """Prices 100, 120, 90, 110 -> peak 120, trough 90 -> drawdown = -25.0%."""
    m = compute_asset_metrics([100.0, 120.0, 90.0, 110.0])
    assert m["max_drawdown"] == -25.0


def test_05_single_asset_portfolio_matches_asset_alone():
    """Portfolio of one asset at 100% weight has identical volatility, VaR, and CAGR as that asset alone."""
    # Use 10 daily points (> 5 so percentile VaR path is used consistently)
    price_series = [100.0, 102.0, 101.0, 104.0, 103.0, 106.0, 105.0, 108.0, 107.0, 110.0]
    dates = [f"2026-01-{i+1:02d}" for i in range(len(price_series))]

    solo = compute_asset_metrics(price_series, trading_days_per_year=252)
    port = compute_portfolio_simulation(
        dates=dates,
        symbols=["SOLO"],
        prices_matrix=np.array(price_series).reshape(-1, 1),
        weights_dict={"SOLO": 100.0},
        initial_amount=10000.0,
        annualization_days=252,
        allow_fractional_map={"SOLO": True},
    )
    pm = port["metrics"]
    assert pm["annualized_volatility"] == solo["volatility"]
    assert pm["var_95"] == solo["var_95_pct"]
    assert pm["expected_cagr"] == solo["cagr"]
    assert pm["max_drawdown"] == solo["max_drawdown"]


def test_06_hhi_concentration():
    """Two assets at 50% each give HHI = 0.5; four assets at 25% each give HHI = 0.25."""
    dates = ["2026-01-01", "2026-01-02", "2026-01-03"]
    mat_2 = np.array([[100.0, 100.0], [102.0, 99.0], [104.0, 101.0]])
    sim_2 = compute_portfolio_simulation(
        dates=dates,
        symbols=["A", "B"],
        prices_matrix=mat_2,
        weights_dict={"A": 50.0, "B": 50.0},
    )
    assert sim_2["metrics"]["herfindahl_index"] == 0.5

    mat_4 = np.array([
        [100.0, 100.0, 100.0, 100.0],
        [102.0, 99.0, 101.0, 100.5],
        [104.0, 101.0, 102.0, 101.0],
    ])
    sim_4 = compute_portfolio_simulation(
        dates=dates,
        symbols=["A", "B", "C", "D"],
        prices_matrix=mat_4,
        weights_dict={"A": 25.0, "B": 25.0, "C": 25.0, "D": 25.0},
    )
    assert sim_4["metrics"]["herfindahl_index"] == 0.25


def test_07_risk_contributions_sum_to_100():
    """Marginal risk contributions across mixed assets add up to 100%."""
    dates = [f"2026-01-{i+1:02d}" for i in range(6)]
    mat = np.array([
        [100.0, 200.0, 50.0],
        [102.0, 198.0, 52.0],
        [101.0, 204.0, 49.0],
        [105.0, 202.0, 55.0],
        [104.0, 206.0, 53.0],
        [108.0, 205.0, 58.0],
    ])
    sim = compute_portfolio_simulation(
        dates=dates,
        symbols=["A", "B", "C"],
        prices_matrix=mat,
        weights_dict={"A": 40.0, "B": 35.0, "C": 25.0},
    )
    total_rc = sum(c["risk_contribution_pct"] for c in sim["asset_contributions"])
    assert math.isclose(total_rc, 100.0, abs_tol=0.05)


def test_08_self_correlation_is_exactly_one():
    """Correlation of an asset with itself is exactly 1.0 (both diagonal and identical return series)."""
    dates = ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04"]
    mat = np.array([
        [100.0, 200.0],
        [105.0, 210.0],
        [102.0, 204.0],
        [108.0, 216.0],
    ])
    sim = compute_portfolio_simulation(
        dates=dates,
        symbols=["X", "X_COPY"],
        prices_matrix=mat,
        weights_dict={"X": 50.0, "X_COPY": 50.0},
    )
    cm = sim["correlation_matrix"]["matrix"]
    assert cm[0][0] == 1.0
    assert cm[1][1] == 1.0
    assert cm[0][1] == 1.0
    assert cm[1][0] == 1.0


def test_09_usd_inr_doubles_doubles_inr_value():
    """If USD/INR doubles (80 -> 160) while USD asset price stays $100, INR value doubles."""
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    TestSession = sessionmaker(bind=engine)
    db = TestSession()
    try:
        db.add(Asset(
            symbol="USDINR", name="USD/INR", category="Forex",
            current_price=160.0, currency="INR", fx_rate_to_inr=1.0,
            risk_level="Low", description="FX", volatility_1y=0.0,
            cagr_3y=0.0, sharpe_ratio=0.0, max_drawdown=0.0, trading_days_per_year=260
        ))
        db.add(Asset(
            symbol="US_FLAT", name="Flat US Stock", category="US Stocks",
            current_price=100.0, currency="USD", fx_rate_to_inr=160.0,
            risk_level="Low", description="US", volatility_1y=0.0,
            cagr_3y=0.0, sharpe_ratio=0.0, max_drawdown=0.0, trading_days_per_year=252,
            allow_fractional=True
        ))
        db.add_all([
            HistoricalPrice(symbol="USDINR", date="2026-01-01", close_price=80.0),
            HistoricalPrice(symbol="USDINR", date="2026-01-02", close_price=160.0),
            HistoricalPrice(symbol="US_FLAT", date="2026-01-01", close_price=100.0),
            HistoricalPrice(symbol="US_FLAT", date="2026-01-02", close_price=100.0),
        ])
        db.commit()

        dates, mat, ann_days = get_asset_prices_data(["US_FLAT"], db, base_currency="INR")
        assert mat[0, 0] == 8000.0    # $100 * 80
        assert mat[1, 0] == 16000.0   # $100 * 160

        sim = compute_portfolio_simulation(
            dates=dates,
            symbols=["US_FLAT"],
            prices_matrix=mat,
            weights_dict={"US_FLAT": 100.0},
            initial_amount=8000.0,
            annualization_days=ann_days,
            allow_fractional_map={"US_FLAT": True},
        )
        assert sim["metrics"]["total_value"] == 16000.0
        assert sim["metrics"]["total_pnl_pct"] == 100.0
    finally:
        db.close()


def test_10_non_100_percent_weights_rejected():
    """Weights not adding to 100% are rejected with HTTP 400 across simulation, scenario, and risk endpoints."""
    bad_items = [{"symbol": "RELIANCE", "weight_pct": 60.0}, {"symbol": "BTC", "weight_pct": 20.0}]

    r_sim = _req("POST", "/api/simulations", json={
        "name": "Bad Sum", "initial_amount": 10000.0, "currency": "INR", "items": bad_items
    })
    assert r_sim.status_code == 400

    r_scen = _req("POST", "/api/scenarios/compare", json={
        "portfolio_a_name": "A", "portfolio_a_amount": 10000.0, "portfolio_a_items": bad_items,
        "portfolio_b_name": "B", "portfolio_b_amount": 10000.0, "portfolio_b_items": [{"symbol": "RELIANCE", "weight_pct": 100.0}]
    })
    assert r_scen.status_code == 400

    r_risk = _req("POST", "/api/risk/analyze-portfolio", json={
        "initial_amount": 10000.0, "currency": "INR", "items": bad_items
    })
    assert r_risk.status_code == 400
