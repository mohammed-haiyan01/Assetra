"""
Editable rule table & constraints for Assetra Personalized Plan generator.

Every asset-class weight, cap, and horizon rule lives in this single config file
so assumptions stay transparent, auditable, and easy to tune without code changes.
"""

from typing import Dict

MIN_AMOUNT_INR: float = 1000.0
MIN_YEARS: int = 1
MAX_YEARS: int = 10

SINGLE_ASSET_CAP_PCT: float = 35.0

CRYPTO_MAX_PCT_BY_RISK: Dict[str, float] = {
    "Low": 0.0,
    "Moderate": 5.0,
    "High": 10.0,
}

# Forex pairs are excluded from automatic plan generation by default;
# users may still add or swap them manually.
EXCLUDED_DEFAULT_CATEGORIES = {"Forex"}

EQUITY_CATEGORIES = {"Indian Stocks", "US Stocks", "Mutual Funds"}

EDUCATIONAL_DISCLAIMER = (
    "Educational illustration only. Assetra is not a SEBI-registered investment adviser "
    "and this is not personalised investment advice."
)

# Horizon buckets:
# - "short":  1-2 years
# - "medium": 3-5 years
# - "long":   6-10 years
#
# Invariants verified by pytest:
# 1. Every bucket sums to exactly 100.0%.
# 2. Shorter horizons never have more equity (Indian Stocks + US Stocks + Mutual Funds)
#    or more crypto than longer horizons within the same risk level.
# 3. Crypto obeys 0% (Low), <= 5% (Moderate), <= 10% (High).
TARGET_ALLOCATION_RULES: Dict[str, Dict[str, Dict[str, float]]] = {
    "Low": {
        "short": {
            "Gold": 30.0,
            "Mutual Funds": 60.0,
            "Indian Stocks": 10.0,
            "US Stocks": 0.0,
            "Cryptocurrencies": 0.0,
        },
        "medium": {
            "Gold": 25.0,
            "Mutual Funds": 55.0,
            "Indian Stocks": 15.0,
            "US Stocks": 5.0,
            "Cryptocurrencies": 0.0,
        },
        "long": {
            "Gold": 20.0,
            "Mutual Funds": 55.0,
            "Indian Stocks": 15.0,
            "US Stocks": 10.0,
            "Cryptocurrencies": 0.0,
        },
    },
    "Moderate": {
        "short": {
            "Gold": 25.0,
            "Mutual Funds": 33.0,
            "Indian Stocks": 22.0,
            "US Stocks": 16.0,
            "Cryptocurrencies": 4.0,
        },
        "medium": {
            "Gold": 20.0,
            "Mutual Funds": 30.0,
            "Indian Stocks": 25.0,
            "US Stocks": 20.0,
            "Cryptocurrencies": 5.0,
        },
        "long": {
            "Gold": 15.0,
            "Mutual Funds": 28.0,
            "Indian Stocks": 27.0,
            "US Stocks": 25.0,
            "Cryptocurrencies": 5.0,
        },
    },
    "High": {
        "short": {
            "Gold": 15.0,
            "Mutual Funds": 22.0,
            "Indian Stocks": 28.0,
            "US Stocks": 27.0,
            "Cryptocurrencies": 8.0,
        },
        "medium": {
            "Gold": 10.0,
            "Mutual Funds": 20.0,
            "Indian Stocks": 30.0,
            "US Stocks": 31.0,
            "Cryptocurrencies": 9.0,
        },
        "long": {
            "Gold": 5.0,
            "Mutual Funds": 18.0,
            "Indian Stocks": 32.0,
            "US Stocks": 35.0,
            "Cryptocurrencies": 10.0,
        },
    },
}

ROLE_BY_CATEGORY: Dict[str, Dict[str, str]] = {
    "Gold": {
        "Low": "Primary Stabilizer & Inflation Hedge",
        "Moderate": "Stabilizer & Crisis Hedge",
        "High": "Defensive Hedge",
    },
    "Mutual Funds": {
        "Low": "Core Low-Volatility Compounder",
        "Moderate": "Core Diversified Equity Anchor",
        "High": "Core Equity Growth",
    },
    "Indian Stocks": {
        "Low": "Blue-Chip Domestic Stabilizer",
        "Moderate": "Domestic Equity Growth",
        "High": "High-Conviction Domestic Growth",
    },
    "US Stocks": {
        "Low": "Global Tech Diversifier",
        "Moderate": "Global Equity Growth",
        "High": "Aggressive Global Growth",
    },
    "Cryptocurrencies": {
        "Low": "Excluded",
        "Moderate": "Capped Asymmetric Satellite",
        "High": "High-Beta Satellite",
    },
    "Forex": {
        "Low": "Manual Currency Hedge",
        "Moderate": "Manual Currency Hedge",
        "High": "Manual Currency Hedge",
    },
}


def horizon_bucket_for_years(years: int) -> str:
    if years <= 2:
        return "short"
    if years <= 5:
        return "medium"
    return "long"


def normalize_risk_level(risk_level: str) -> str:
    cleaned = (risk_level or "").strip().lower()
    mapping = {"low": "Low", "moderate": "Moderate", "high": "High"}
    if cleaned not in mapping:
        raise ValueError("risk_level must be one of Low, Moderate, or High.")
    return mapping[cleaned]
