import math
import numpy as np
from typing import Dict, List, Any, Optional

RISK_FREE_RATE_DEFAULT = 0.065  # 6.5% standard sovereign benchmark rate


def compute_asset_metrics(
    prices_list: List[float],
    risk_free_rate: float = RISK_FREE_RATE_DEFAULT,
    trading_days_per_year: int = 252
) -> Dict[str, float]:
    """
    Computes CAGR, Annualized Volatility, Sharpe Ratio, Max Drawdown, and VaR 95%
    for a single price/NAV/exchange-rate series using NumPy and the asset's native market calendar.
    """
    if len(prices_list) < 2:
        return {
            "cagr": 0.0,
            "volatility": 0.0,
            "sharpe_ratio": 0.0,
            "max_drawdown": 0.0,
            "var_95_pct": 0.0,
        }

    prices = np.array(prices_list, dtype=float)
    daily_returns = np.diff(prices) / np.maximum(prices[:-1], 1e-8)

    # 1. CAGR calibrated to asset's calendar (252 equities/MF/gold, 260 forex, 365 crypto)
    total_periods = max(len(prices) - 1, 1)
    years = max(total_periods / float(trading_days_per_year), 0.1)
    start_p = prices[0]
    end_p = prices[-1]
    cagr = ((end_p / max(start_p, 1e-8)) ** (1.0 / years) - 1.0) * 100.0

    # 2. Annualized Volatility
    daily_vol = float(np.std(daily_returns, ddof=1)) if len(daily_returns) > 1 else 0.0
    ann_volatility = daily_vol * np.sqrt(float(trading_days_per_year)) * 100.0

    # 3. Sharpe Ratio
    ann_return_fraction = cagr / 100.0
    vol_fraction = ann_volatility / 100.0
    sharpe = (ann_return_fraction - risk_free_rate) / max(vol_fraction, 1e-4)

    # 4. Maximum Drawdown (MDD)
    cum_peaks = np.maximum.accumulate(prices)
    drawdowns = (prices - cum_peaks) / np.maximum(cum_peaks, 1e-8)
    max_dd = float(np.min(drawdowns)) * 100.0

    # 5. Historical Value at Risk (95% confidence 1-day)
    var_95_daily = float(-np.percentile(daily_returns, 5)) * 100.0 if len(daily_returns) > 5 else daily_vol * 1.645 * 100.0

    return {
        "cagr": round(float(cagr), 2),
        "volatility": round(float(ann_volatility), 2),
        "sharpe_ratio": round(float(sharpe), 2),
        "max_drawdown": round(float(max_dd), 2),
        "var_95_pct": round(float(var_95_daily), 2),
    }


def compute_units_and_residual(
    allocated_amount: float,
    price_in_base: float,
    allow_fractional: bool = True
) -> Dict[str, float]:
    """
    Computes exact units held and residual uninvested cash.
    Whole units (floor) are enforced for equities/ETFs when allow_fractional=False
    and allocated_amount >= price_in_base.
    """
    price = max(float(price_in_base), 1e-8)
    amt = max(float(allocated_amount), 0.0)
    if not allow_fractional and amt >= price:
        units = float(math.floor(amt / price))
        cash_residual = max(0.0, amt - (units * price))
        return {"units": units, "cash_residual": round(cash_residual, 2)}
    return {"units": amt / price, "cash_residual": 0.0}


def compute_portfolio_simulation(
    dates: List[str],
    symbols: List[str],
    prices_matrix: np.ndarray,  # T x K matrix of prices in common portfolio base currency (e.g. INR)
    weights_dict: Dict[str, float],
    initial_amount: float = 10000.0,
    risk_free_rate: float = RISK_FREE_RATE_DEFAULT,
    annualization_days: int = 252,
    allow_fractional_map: Optional[Dict[str, bool]] = None
) -> Dict[str, Any]:
    """
    Unified Multi-Asset Portfolio Engine.
    Computes buy-and-hold backtest curve, unit quantities (whole vs fractional),
    per-asset & portfolio P&L, covariance volatility, Sharpe ratio, MDD, VaR 95%,
    HHI concentration, diversification score, and Pearson correlation matrix.
    """
    if len(symbols) == 0 or prices_matrix.shape[0] < 2:
        raise ValueError("Insufficient overlapping historical data points for selected assets.")

    raw_weights = np.array([weights_dict.get(s, 0.0) for s in symbols], dtype=float)
    total_w = np.sum(raw_weights)
    if total_w <= 0:
        weights = np.ones(len(symbols)) / len(symbols)
    else:
        weights = raw_weights / total_w

    daily_returns_mat = (prices_matrix[1:] - prices_matrix[:-1]) / np.maximum(prices_matrix[:-1], 1e-8)

    allocated_amounts = initial_amount * weights
    start_prices = np.maximum(prices_matrix[0], 1e-8)
    end_prices = np.maximum(prices_matrix[-1], 1e-8)

    hist_units = np.zeros(len(symbols), dtype=float)
    cash_residuals = np.zeros(len(symbols), dtype=float)
    for i, sym in enumerate(symbols):
        allow_frac = True if allow_fractional_map is None else allow_fractional_map.get(sym, True)
        ur = compute_units_and_residual(allocated_amounts[i], start_prices[i], allow_fractional=allow_frac)
        hist_units[i] = ur["units"]
        cash_residuals[i] = ur["cash_residual"]

    # Portfolio daily values: T (invested units * daily prices + uninvested cash residuals)
    portfolio_values = np.sum(prices_matrix * hist_units, axis=1) + np.sum(cash_residuals)
    portfolio_daily_returns = np.diff(portfolio_values) / np.maximum(portfolio_values[:-1], 1e-8)

    # Benchmark: equal-weighted basket simulation
    equal_weights = np.ones(len(symbols)) / len(symbols)
    bench_units = (initial_amount * equal_weights) / start_prices
    bench_values = np.sum(prices_matrix * bench_units, axis=1)

    # Sample up to ~75 points for charts
    backtest_series = []
    step = max(1, len(dates) // 75)
    for i in range(0, len(dates), step):
        backtest_series.append({
            "date": dates[i],
            "portfolio_value": round(float(portfolio_values[i]), 2),
            "benchmark_value": round(float(bench_values[i]), 2),
        })
    if dates and (backtest_series[-1]["date"] != dates[-1]):
        backtest_series.append({
            "date": dates[-1],
            "portfolio_value": round(float(portfolio_values[-1]), 2),
            "benchmark_value": round(float(bench_values[-1]), 2),
        })

    # 2. Portfolio CAGR & P&L
    total_days = max(len(portfolio_daily_returns), 1)
    years = max(total_days / float(annualization_days), 0.1)
    end_val = float(portfolio_values[-1])
    total_pnl_amount = end_val - initial_amount
    total_pnl_pct = (total_pnl_amount / max(initial_amount, 1e-8)) * 100.0
    expected_cagr = ((end_val / max(initial_amount, 1e-8)) ** (1.0 / years) - 1.0) * 100.0

    # 3. Portfolio Annualized Volatility using Covariance matrix
    if daily_returns_mat.shape[0] < 2:
        cov_matrix = np.zeros((len(symbols), len(symbols)), dtype=float)
    else:
        cov_matrix = np.cov(daily_returns_mat, rowvar=False) * float(annualization_days)
        if cov_matrix.ndim == 0:
            cov_matrix = np.array([[float(cov_matrix)]])
    cov_matrix = np.nan_to_num(cov_matrix, nan=0.0)

    port_variance = float(np.dot(weights.T, np.dot(cov_matrix, weights)))
    ann_volatility = np.sqrt(max(port_variance, 1e-8)) * 100.0

    # 4. Sharpe Ratio
    cagr_frac = expected_cagr / 100.0
    vol_frac = ann_volatility / 100.0
    sharpe = (cagr_frac - risk_free_rate) / max(vol_frac, 1e-4)

    # 5. Maximum Drawdown
    cum_peaks = np.maximum.accumulate(portfolio_values)
    drawdowns = (portfolio_values - cum_peaks) / np.maximum(cum_peaks, 1e-8)
    max_dd = float(np.min(drawdowns)) * 100.0

    # 6. Value at Risk (VaR 95% 1-day)
    var_95_daily_pct = float(-np.percentile(portfolio_daily_returns, 5)) * 100.0
    var_95_amount = (var_95_daily_pct / 100.0) * initial_amount

    # 7. Herfindahl-Hirschman Index (Concentration)
    hhi = float(np.sum(weights ** 2))
    n_assets = len(symbols)
    if n_assets > 1:
        min_hhi = 1.0 / n_assets
        diversification_score = max(0.0, min(100.0, (1.0 - (hhi - min_hhi) / (1.0 - min_hhi)) * 100.0))
    else:
        diversification_score = 0.0

    if hhi > 0.40:
        concentration_level = "High Concentration"
    elif hhi > 0.22:
        concentration_level = "Moderate Concentration"
    else:
        concentration_level = "Well Diversified"

    if ann_volatility < 12.0:
        risk_category = "Conservative (Low Risk)"
    elif ann_volatility < 22.0:
        risk_category = "Balanced (Moderate Risk)"
    elif ann_volatility < 35.0:
        risk_category = "Growth (High Risk)"
    else:
        risk_category = "Aggressive (Very High Risk)"

    # 8. Pearson Correlation Matrix: K x K
    if daily_returns_mat.shape[0] < 2:
        corr_matrix = np.eye(len(symbols), dtype=float)
    else:
        corr_matrix = np.corrcoef(daily_returns_mat, rowvar=False)
        if corr_matrix.ndim == 0:
            corr_matrix = np.array([[1.0]])
    corr_matrix = np.nan_to_num(corr_matrix, nan=0.0)
    corr_matrix_list = np.round(corr_matrix, 2).tolist()

    # 9. Asset Individual Risk, Contribution to Total Risk, and Per-Asset Simulated P&L
    marginal_contrib = np.dot(cov_matrix, weights) / max(np.sqrt(port_variance), 1e-6)
    risk_contributions = (weights * marginal_contrib) / max(np.sqrt(port_variance), 1e-6) * 100.0

    asset_contributions = []
    per_asset_pnl = {}
    for i, sym in enumerate(symbols):
        sym_prices = prices_matrix[:, i]
        indiv_metrics = compute_asset_metrics(list(sym_prices), risk_free_rate, annualization_days)

        alloc_i = float(allocated_amounts[i])
        sim_val_i = float(hist_units[i] * end_prices[i] + cash_residuals[i])
        pnl_amt_i = sim_val_i - alloc_i
        pnl_pct_i = (pnl_amt_i / max(alloc_i, 1e-8)) * 100.0

        per_asset_pnl[sym] = {
            "allocated_amount": round(alloc_i, 2),
            "simulated_current_value": round(sim_val_i, 2),
            "profit_loss_amount": round(pnl_amt_i, 2),
            "profit_loss_pct": round(pnl_pct_i, 2),
            "historical_units": round(float(hist_units[i]), 6),
            "cash_residual": round(float(cash_residuals[i]), 2),
        }

        asset_contributions.append({
            "symbol": sym,
            "weight_pct": round(float(weights[i] * 100.0), 2),
            "risk_contribution_pct": round(float(risk_contributions[i]), 2),
            "volatility_individual": indiv_metrics["volatility"],
            "cagr_individual": indiv_metrics["cagr"],
        })

    return {
        "metrics": {
            "expected_cagr": round(float(expected_cagr), 2),
            "annualized_volatility": round(float(ann_volatility), 2),
            "sharpe_ratio": round(float(sharpe), 2),
            "max_drawdown": round(float(max_dd), 2),
            "var_95": round(float(var_95_daily_pct), 2),
            "diversification_score": round(float(diversification_score), 1),
            "risk_category": risk_category,
            "total_value": round(float(end_val), 2),
            "total_pnl_amount": round(float(total_pnl_amount), 2),
            "total_pnl_pct": round(float(total_pnl_pct), 2),
            "herfindahl_index": round(float(hhi), 4),
        },
        "concentration_level": concentration_level,
        "var_95_amount": round(float(var_95_amount), 2),
        "backtest_series": backtest_series,
        "correlation_matrix": {
            "symbols": symbols,
            "matrix": corr_matrix_list
        },
        "asset_contributions": asset_contributions,
        "per_asset_pnl": per_asset_pnl
    }
