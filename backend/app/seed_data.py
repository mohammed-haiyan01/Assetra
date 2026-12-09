import os
import json
import numpy as np
from datetime import datetime, timedelta
from sqlalchemy import text
from sqlalchemy.orm import Session
from .models import Asset, HistoricalPrice, VirtualPortfolio, PortfolioItem
from .services.quant_engine import compute_asset_metrics, compute_units_and_residual
from .services.market_data_fetcher import fetch_real_asset_history

USD_TO_INR_FALLBACK = 84.20

SEED_ASSETS = [
    # 1. INDIAN STOCKS (Whole Shares, NSE/BSE 252d)
    {
        "symbol": "RELIANCE",
        "name": "Reliance Industries Ltd",
        "category": "Indian Stocks",
        "current_price": 2980.50,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "Adj. Close Price",
        "unit_label": "Shares",
        "allow_fractional": False,
        "market_calendar": "NSE/BSE (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Moderate",
        "description": "India's largest conglomerate spanning petrochemicals, telecom (Jio), retail, and new energy. Uses corporate-action-adjusted prices.",
        "market_cap_or_aum": "₹20.1 Lakh Cr",
        "expense_or_pe": "P/E: 26.4",
        "asset_metadata": {"exchange": "NSE", "sector": "Energy & Telecom", "dividend_yield": "0.34%", "corporate_action_adj": "Split & Bonus Adjusted"},
        "base_annual_return": 0.16,
        "base_annual_vol": 0.19,
    },
    {
        "symbol": "TCS",
        "name": "Tata Consultancy Services",
        "category": "Indian Stocks",
        "current_price": 3840.00,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "Adj. Close Price",
        "unit_label": "Shares",
        "allow_fractional": False,
        "market_calendar": "NSE/BSE (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Moderate",
        "description": "Global leader in IT consulting and enterprise digital transformation with strong cash flows and consistent dividend payouts.",
        "market_cap_or_aum": "₹13.9 Lakh Cr",
        "expense_or_pe": "P/E: 29.1",
        "asset_metadata": {"exchange": "NSE", "sector": "IT Services", "dividend_yield": "1.45%", "corporate_action_adj": "Dividend & Buyback Adjusted"},
        "base_annual_return": 0.14,
        "base_annual_vol": 0.17,
    },
    {
        "symbol": "INFY",
        "name": "Infosys Ltd",
        "category": "Indian Stocks",
        "current_price": 1720.25,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "Adj. Close Price",
        "unit_label": "Shares",
        "allow_fractional": False,
        "market_calendar": "NSE/BSE (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Moderate",
        "description": "Premier digital services and consulting multinational serving global Fortune 500 enterprises.",
        "market_cap_or_aum": "₹7.1 Lakh Cr",
        "expense_or_pe": "P/E: 27.8",
        "asset_metadata": {"exchange": "NSE", "sector": "IT Services", "dividend_yield": "2.10%", "corporate_action_adj": "Split Adjusted"},
        "base_annual_return": 0.13,
        "base_annual_vol": 0.20,
    },
    {
        "symbol": "HDFCBANK",
        "name": "HDFC Bank Ltd",
        "category": "Indian Stocks",
        "current_price": 1650.00,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "Adj. Close Price",
        "unit_label": "Shares",
        "allow_fractional": False,
        "market_calendar": "NSE/BSE (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Moderate",
        "description": "India's largest private sector bank offering retail, corporate, and digital financial infrastructure.",
        "market_cap_or_aum": "₹12.5 Lakh Cr",
        "expense_or_pe": "P/E: 19.2",
        "asset_metadata": {"exchange": "NSE", "sector": "Banking & Finance", "dividend_yield": "1.18%", "corporate_action_adj": "Merger Adjusted"},
        "base_annual_return": 0.12,
        "base_annual_vol": 0.16,
    },

    # 2. US STOCKS (Fractional shares supported, NASDAQ 252d)
    {
        "symbol": "AAPL",
        "name": "Apple Inc.",
        "category": "US Stocks",
        "current_price": 228.50,
        "currency": "USD",
        "fx_rate_to_inr": USD_TO_INR_FALLBACK,
        "price_label": "Adj. Close (USD)",
        "unit_label": "Shares",
        "allow_fractional": True,
        "market_calendar": "NASDAQ (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Moderate",
        "description": "Global consumer technology leader known for iPhone, Mac, Services ecosystem, and massive free cash flow. Quoted in USD; converted via historical USD/INR.",
        "market_cap_or_aum": "$3.45 Trillion",
        "expense_or_pe": "P/E: 33.2",
        "asset_metadata": {"exchange": "NASDAQ", "sector": "Consumer Technology", "dividend_yield": "0.44%", "corporate_action_adj": "4-for-1 Split Adjusted"},
        "base_annual_return": 0.22,
        "base_annual_vol": 0.22,
    },
    {
        "symbol": "MSFT",
        "name": "Microsoft Corporation",
        "category": "US Stocks",
        "current_price": 418.20,
        "currency": "USD",
        "fx_rate_to_inr": USD_TO_INR_FALLBACK,
        "price_label": "Adj. Close (USD)",
        "unit_label": "Shares",
        "allow_fractional": True,
        "market_calendar": "NASDAQ (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Moderate",
        "description": "Enterprise cloud (Azure), productivity software, and AI infrastructure leader with diversified recurring revenues.",
        "market_cap_or_aum": "$3.11 Trillion",
        "expense_or_pe": "P/E: 35.4",
        "asset_metadata": {"exchange": "NASDAQ", "sector": "Cloud & AI Software", "dividend_yield": "0.72%", "corporate_action_adj": "Dividend Adjusted"},
        "base_annual_return": 0.24,
        "base_annual_vol": 0.21,
    },
    {
        "symbol": "NVDA",
        "name": "NVIDIA Corporation",
        "category": "US Stocks",
        "current_price": 138.40,
        "currency": "USD",
        "fx_rate_to_inr": USD_TO_INR_FALLBACK,
        "price_label": "Adj. Close (USD)",
        "unit_label": "Shares",
        "allow_fractional": True,
        "market_calendar": "NASDAQ (252d)",
        "trading_days_per_year": 252,
        "risk_level": "High",
        "description": "Dominant accelerated computing and AI GPU semiconductor designer with strong revenue momentum and elevated beta.",
        "market_cap_or_aum": "$3.38 Trillion",
        "expense_or_pe": "P/E: 54.0",
        "asset_metadata": {"exchange": "NASDAQ", "sector": "Semiconductors / AI", "dividend_yield": "0.03%", "corporate_action_adj": "10-for-1 Split Adjusted"},
        "base_annual_return": 0.42,
        "base_annual_vol": 0.39,
    },

    # 3. GOLD
    {
        "symbol": "GOLD_SGB",
        "name": "Gold 24K (benchmark)",
        "category": "Gold",
        "current_price": 7250.00,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "Benchmark Price (/g)",
        "unit_label": "Grams",
        "allow_fractional": True,
        "market_calendar": "Bullion/MCX (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Low",
        "description": "Gold 24K (benchmark), derived from COMEX gold futures × USD/INR, not an actual Sovereign Gold Bond. Priced per gram in INR (gold price × USD/INR: COMEX GC=F × INR=X ÷ 31.1035 g/oz).",
        "market_cap_or_aum": "Global Bullion",
        "expense_or_pe": "Derived: gold price × USD/INR",
        "asset_metadata": {
            "purity": "999.9 (24 Karat)",
            "pricing_unit": "INR per 1 Gram",
            "derivation": "Derived from gold price × USD/INR",
            "benchmark": "COMEX × USD/INR"
        },
        "base_annual_return": 0.11,
        "base_annual_vol": 0.11,
    },
    {
        "symbol": "GOLD_BEES",
        "name": "Nippon India ETF Gold BeES",
        "category": "Gold",
        "current_price": 63.80,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "ETF Market Price",
        "unit_label": "ETF Units",
        "allow_fractional": False,
        "market_calendar": "NSE ETF (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Low",
        "description": "Exchange-traded gold fund offering dematerialized liquidity and whole-unit ETF tracking of physical spot gold.",
        "market_cap_or_aum": "₹14,200 Cr AUM",
        "expense_or_pe": "Expense: 0.52%",
        "asset_metadata": {"underlying": "Physical Gold (0.01g/unit)", "expense_ratio": "0.52%", "tracking_error": "0.18%", "exchange": "NSE"},
        "base_annual_return": 0.105,
        "base_annual_vol": 0.115,
    },

    # 4. MUTUAL FUNDS (AMFI NAV, fractional units)
    {
        "symbol": "NIFTY50_INDEX",
        "name": "UTI Nifty 50 Index Fund (Direct)",
        "category": "Mutual Funds",
        "current_price": 182.42,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "NAV",
        "unit_label": "MF Units",
        "allow_fractional": True,
        "market_calendar": "AMFI NAV (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Moderate",
        "description": "Passive index mutual fund replicating Nifty 50 TRI across India's top 50 blue-chip companies. Priced via daily AMFI NAV.",
        "market_cap_or_aum": "₹28,500 Cr AUM",
        "expense_or_pe": "TER: 0.15%",
        "asset_metadata": {"fund_category": "Large-Cap Index", "expense_ratio": "0.15%", "exit_load": "Nil", "amfi_scheme": "120716"},
        "base_annual_return": 0.145,
        "base_annual_vol": 0.15,
    },
    {
        "symbol": "PARAG_PARIKH_FLEXI",
        "name": "Parag Parikh Flexi Cap Fund (Direct)",
        "category": "Mutual Funds",
        "current_price": 97.44,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "NAV",
        "unit_label": "MF Units",
        "allow_fractional": True,
        "market_calendar": "AMFI NAV (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Moderate",
        "description": "Value-oriented flexi-cap mutual fund allocating across Indian large/mid-cap equities and select global technology stocks.",
        "market_cap_or_aum": "₹65,000 Cr AUM",
        "expense_or_pe": "TER: 0.65%",
        "asset_metadata": {"fund_category": "Flexi-Cap Value", "expense_ratio": "0.65%", "exit_load": "2% (<365 days)", "amfi_scheme": "122639"},
        "base_annual_return": 0.175,
        "base_annual_vol": 0.16,
    },
    {
        "symbol": "HDFC_MIDCAP",
        "name": "HDFC Mid-Cap Fund (Direct)",
        "category": "Mutual Funds",
        "current_price": 233.62,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "NAV",
        "unit_label": "MF Units",
        "allow_fractional": True,
        "market_calendar": "AMFI NAV (252d)",
        "trading_days_per_year": 252,
        "risk_level": "High",
        "description": "Actively managed mid-cap equity mutual fund focused on emerging industrial, financial, and healthcare leaders.",
        "market_cap_or_aum": "₹62,000 Cr AUM",
        "expense_or_pe": "TER: 0.78%",
        "asset_metadata": {"fund_category": "Mid-Cap Equity", "expense_ratio": "0.78%", "exit_load": "1% (<365 days)", "amfi_scheme": "118989"},
        "base_annual_return": 0.22,
        "base_annual_vol": 0.21,
    },

    # 5. FOREX / CURRENCY PAIRS (260d)
    {
        "symbol": "USDINR",
        "name": "US Dollar / Indian Rupee",
        "category": "Forex",
        "current_price": 84.20,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "Exchange Rate",
        "unit_label": "USD",
        "allow_fractional": True,
        "market_calendar": "Forex 24x5 (260d)",
        "trading_days_per_year": 260,
        "risk_level": "Low",
        "description": "Spot exchange rate representing 1 US Dollar in Indian Rupees. Used for currency hedging and USD asset conversion.",
        "market_cap_or_aum": "Global Sovereign FX",
        "expense_or_pe": "Spread: 2 Pips",
        "asset_metadata": {"base_ccy": "USD", "quote_ccy": "INR", "pip_size": "0.01 INR", "rate_differential": "+2.25%"},
        "base_annual_return": 0.035,
        "base_annual_vol": 0.045,
    },
    {
        "symbol": "EURINR",
        "name": "Euro / Indian Rupee",
        "category": "Forex",
        "current_price": 91.20,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "Exchange Rate",
        "unit_label": "EUR",
        "allow_fractional": True,
        "market_calendar": "Forex 24x5 (260d)",
        "trading_days_per_year": 260,
        "risk_level": "Low",
        "description": "Exchange rate pairing the Euro against the Indian Rupee, reflecting EU-India trade balances and ECB/RBI rate spreads.",
        "market_cap_or_aum": "Global Sovereign FX",
        "expense_or_pe": "Spread: 4 Pips",
        "asset_metadata": {"base_ccy": "EUR", "quote_ccy": "INR", "pip_size": "0.01 INR", "rate_differential": "+3.10%"},
        "base_annual_return": 0.030,
        "base_annual_vol": 0.065,
    },
    {
        "symbol": "GBPUSD",
        "name": "British Pound / US Dollar",
        "category": "Forex",
        "current_price": 1.2750,
        "currency": "USD",
        "fx_rate_to_inr": USD_TO_INR_FALLBACK,
        "price_label": "Exchange Rate",
        "unit_label": "GBP",
        "allow_fractional": True,
        "market_calendar": "Forex 24x5 (260d)",
        "trading_days_per_year": 260,
        "risk_level": "Low",
        "description": "Major G10 currency pair ('Cable') quoting 1 British Pound Sterling in US Dollars.",
        "market_cap_or_aum": "G10 Major Pair",
        "expense_or_pe": "Spread: 1.5 Pips",
        "asset_metadata": {"base_ccy": "GBP", "quote_ccy": "USD", "pip_size": "0.0001 USD", "rate_differential": "+0.25%"},
        "base_annual_return": 0.025,
        "base_annual_vol": 0.075,
    },

    # 6. CRYPTOCURRENCIES (365d 24/7, fractional units)
    {
        "symbol": "BTC",
        "name": "Bitcoin (BTC)",
        "category": "Cryptocurrencies",
        "current_price": 69480.00,
        "currency": "USD",
        "fx_rate_to_inr": USD_TO_INR_FALLBACK,
        "price_label": "Spot Price (USD)",
        "unit_label": "BTC",
        "allow_fractional": True,
        "market_calendar": "Crypto 24/7 (365d)",
        "trading_days_per_year": 365,
        "risk_level": "Very High",
        "description": "Decentralized digital network with a capped 21M supply and 24/7 global trading. Exhibits asymmetric historical upside and extreme volatility.",
        "market_cap_or_aum": "$1.37 Trillion",
        "expense_or_pe": "24/7 Spot Market",
        "asset_metadata": {"network": "Bitcoin L1", "consensus": "Proof of Work", "max_supply": "21,000,000 BTC", "market_hours": "24/7 (365d)"},
        "base_annual_return": 0.45,
        "base_annual_vol": 0.62,
    },
    {
        "symbol": "ETH",
        "name": "Ethereum (ETH)",
        "category": "Cryptocurrencies",
        "current_price": 3385.00,
        "currency": "USD",
        "fx_rate_to_inr": USD_TO_INR_FALLBACK,
        "price_label": "Spot Price (USD)",
        "unit_label": "ETH",
        "allow_fractional": True,
        "market_calendar": "Crypto 24/7 (365d)",
        "trading_days_per_year": 365,
        "risk_level": "Very High",
        "description": "Leading programmable smart-contract blockchain powering DeFi, tokenization, and decentralized applications 24/7.",
        "market_cap_or_aum": "$407 Billion",
        "expense_or_pe": "Staking: ~3.2% APR",
        "asset_metadata": {"network": "Ethereum L1", "consensus": "Proof of Stake", "staking_yield": "~3.2% APR", "market_hours": "24/7 (365d)"},
        "base_annual_return": 0.38,
        "base_annual_vol": 0.68,
    },
    {
        "symbol": "SOL",
        "name": "Solana (SOL)",
        "category": "Cryptocurrencies",
        "current_price": 172.20,
        "currency": "USD",
        "fx_rate_to_inr": USD_TO_INR_FALLBACK,
        "price_label": "Spot Price (USD)",
        "unit_label": "SOL",
        "allow_fractional": True,
        "market_calendar": "Crypto 24/7 (365d)",
        "trading_days_per_year": 365,
        "risk_level": "Very High",
        "description": "High-throughput Proof-of-History blockchain engineered for fast settlement and low transaction fees.",
        "market_cap_or_aum": "$81 Billion",
        "expense_or_pe": "Staking: ~6.5% APR",
        "asset_metadata": {"network": "Solana L1", "consensus": "PoH + PoS", "staking_yield": "~6.5% APR", "market_hours": "24/7 (365d)"},
        "base_annual_return": 0.55,
        "base_annual_vol": 0.85,
    },
]


def generate_historical_prices_for_asset(
    asset_info: dict,
    end_date: datetime = None
) -> list:
    """
    Generates reproducible geometric Brownian motion daily prices calibrated to
    the asset's native market calendar (252d stocks/gold/MF, 260d forex, 365d crypto).
    Tagged explicitly with data_source = 'synthetic'.
    """
    if end_date is None:
        end_date = datetime.now()

    trading_days = asset_info.get("trading_days_per_year", 252)
    np.random.seed(abs(hash(asset_info["symbol"] + "_v2")) % (2**32))

    mu = asset_info["base_annual_return"] / float(trading_days)
    sigma = asset_info["base_annual_vol"] / np.sqrt(float(trading_days))

    daily_shocks = np.random.normal(loc=mu - 0.5 * sigma**2, scale=sigma, size=trading_days)
    cum_factors = np.exp(np.cumsum(daily_shocks))
    scale = asset_info["current_price"] / cum_factors[-1]
    prices = cum_factors * scale

    cur_date = end_date
    date_list = []
    include_weekends = (trading_days == 365)

    while len(date_list) < trading_days:
        if include_weekends or cur_date.weekday() < 5:
            date_list.append(cur_date.strftime("%Y-%m-%d"))
        cur_date -= timedelta(days=1)

    date_list.reverse()

    decimals = 4 if asset_info["current_price"] < 10 else 2
    history_records = []
    prev_p = prices[0]
    for i in range(trading_days):
        p = round(float(prices[i]), decimals)
        d_ret = round(float((p - prev_p) / max(prev_p, 1e-8)), 4) if i > 0 else 0.0
        history_records.append({
            "symbol": asset_info["symbol"],
            "date": date_list[i],
            "close_price": p,
            "daily_return": d_ret,
            "data_source": "synthetic",
        })
        prev_p = p

    return history_records


def ensure_schema_upgraded(engine):
    """Safely checks SQLite columns on assets & historical_prices and upgrades schema if needed."""
    with engine.connect() as conn:
        res_assets = conn.execute(text("PRAGMA table_info(assets)")).fetchall()
        existing_asset_cols = {row[1] for row in res_assets}
        needed_asset_cols = {"allow_fractional", "data_source", "source_provider"}

        res_hp = conn.execute(text("PRAGMA table_info(historical_prices)")).fetchall()
        existing_hp_cols = {row[1] for row in res_hp}

        if (existing_asset_cols and not needed_asset_cols.issubset(existing_asset_cols)) or (
            existing_hp_cols and "data_source" not in existing_hp_cols
        ):
            print("Upgrading SQLite schema for data_source & fractional unit rules...")
            conn.execute(text("DROP TABLE IF EXISTS historical_prices"))
            conn.execute(text("DROP TABLE IF EXISTS assets"))
            conn.commit()


def _populate_assets(db: Session, force_refresh: bool = False, force_synthetic: bool = False) -> Dict[str, str]:
    """
    Populates or refreshes all 18 assets across 6 asset classes.
    Tries real sources first (yfinance, mfapi.in, CoinGecko) unless force_synthetic=True.
    Returns summary dict of {symbol: data_source}.
    """
    use_offline = force_synthetic or (os.getenv("ASSETRA_OFFLINE_SEED") == "1")

    if force_refresh:
        db.query(HistoricalPrice).delete()
        db.query(Asset).delete()
        db.commit()

    # Step 1: Fetch USDINR first to get live spot FX rate for USD-quoted assets
    live_usdinr_spot = USD_TO_INR_FALLBACK
    prefetched_histories = {}

    if not use_offline:
        usdinr_res = fetch_real_asset_history("USDINR")
        if usdinr_res is not None:
            hist, prov = usdinr_res
            prefetched_histories["USDINR"] = (hist, prov)
            live_usdinr_spot = float(hist[-1]["close_price"])

    all_history_objects = []
    source_summary: Dict[str, str] = {}

    for asset_dict in SEED_ASSETS:
        sym = asset_dict["symbol"]
        history = None
        data_source = "synthetic"
        source_provider = "Synthetic GBM"

        if not use_offline:
            if sym in prefetched_histories:
                history, source_provider = prefetched_histories[sym]
                data_source = "real"
            else:
                real_res = fetch_real_asset_history(sym)
                if real_res is not None:
                    history, source_provider = real_res
                    data_source = "real"

        if history is None:
            history = generate_historical_prices_for_asset(asset_dict)
            data_source = "synthetic"
            source_provider = "Synthetic GBM"

        price_list = [h["close_price"] for h in history]
        trading_days = asset_dict.get("trading_days_per_year", 252)
        metrics = compute_asset_metrics(price_list, trading_days_per_year=trading_days)
        latest_price = float(history[-1]["close_price"])
        chg_24h = (
            round(((history[-1]["close_price"] - history[-2]["close_price"]) / max(history[-2]["close_price"], 1e-8)) * 100.0, 2)
            if len(history) > 1
            else 0.0
        )

        fx_rate = 1.0 if asset_dict["currency"] == "INR" else live_usdinr_spot
        is_sim = (data_source != "real")
        data_label = (
            f"Live Market Data ({source_provider})"
            if data_source == "real"
            else "Demo data (Synthetic Educational Dataset)"
        )

        asset_obj = Asset(
            symbol=sym,
            name=asset_dict["name"],
            category=asset_dict["category"],
            current_price=latest_price,
            currency=asset_dict["currency"],
            fx_rate_to_inr=fx_rate,
            price_label=asset_dict.get("price_label", "Market Price"),
            unit_label=asset_dict.get("unit_label", "Shares"),
            allow_fractional=asset_dict.get("allow_fractional", True),
            market_calendar=asset_dict.get("market_calendar", "NSE/BSE (252d)"),
            trading_days_per_year=trading_days,
            risk_level=asset_dict["risk_level"],
            description=asset_dict["description"],
            volatility_1y=metrics["volatility"],
            cagr_3y=metrics["cagr"],
            sharpe_ratio=metrics["sharpe_ratio"],
            max_drawdown=metrics["max_drawdown"],
            change_24h_pct=chg_24h,
            market_cap_or_aum=asset_dict.get("market_cap_or_aum"),
            expense_or_pe=asset_dict.get("expense_or_pe"),
            asset_metadata=json.dumps(asset_dict.get("asset_metadata", {})),
            data_source=data_source,
            source_provider=source_provider,
            data_source_label=data_label,
            is_simulated=is_sim,
        )
        db.add(asset_obj)
        source_summary[sym] = data_source

        for h in history:
            all_history_objects.append(
                HistoricalPrice(
                    symbol=sym,
                    date=h["date"],
                    close_price=h["close_price"],
                    daily_return=h["daily_return"],
                    data_source=h.get("data_source", data_source),
                )
            )

    db.commit()
    db.bulk_save_objects(all_history_objects)
    db.commit()
    print(f"Database populated: {len(SEED_ASSETS)} assets, {len(all_history_objects)} price records.")
    return source_summary


def seed_database_if_empty(db: Session, force_synthetic: bool = False):
    existing = db.query(Asset).all()
    categories_present = {a.category for a in existing}
    required_categories = {"Indian Stocks", "US Stocks", "Gold", "Mutual Funds", "Forex", "Cryptocurrencies"}

    if len(existing) > 0 and required_categories.issubset(categories_present):
        # Upgrade existing 1Y DB cache to 5Y history automatically when real assets have < 400 points
        use_offline = force_synthetic or (os.getenv("ASSETRA_OFFLINE_SEED") == "1")
        if not use_offline:
            real_count = sum(1 for a in existing if (a.data_source or "synthetic") == "real")
            total_hist = db.query(HistoricalPrice).count()
            avg_len = total_hist / max(len(existing), 1)
            if real_count > 0 and avg_len < 400:
                _populate_assets(db, force_refresh=True, force_synthetic=False)
                return

        # Ensure GOLD_SGB metadata reflects renamed benchmark & derivation note
        gold_sgb = db.query(Asset).filter(Asset.symbol == "GOLD_SGB").first()
        gold_seed = next((a for a in SEED_ASSETS if a["symbol"] == "GOLD_SGB"), None)
        if gold_sgb and gold_seed and (
            gold_sgb.name != gold_seed["name"] or gold_sgb.description != gold_seed["description"]
        ):
            gold_sgb.name = gold_seed["name"]
            gold_sgb.description = gold_seed["description"]
            gold_sgb.expense_or_pe = gold_seed["expense_or_pe"]
            gold_sgb.asset_metadata = json.dumps(gold_seed["asset_metadata"])
            db.commit()
        return

    _populate_assets(db, force_refresh=(len(existing) > 0), force_synthetic=force_synthetic)


def refresh_all_market_data(db: Session) -> Dict[str, str]:
    return _populate_assets(db, force_refresh=True, force_synthetic=False)


def ensure_default_portfolio(db: Session):
    if db.query(VirtualPortfolio).count() > 0:
        return

    from .routers.risk import get_asset_prices_data
    from .services.quant_engine import compute_portfolio_simulation

    items_spec = [
        {"symbol": "RELIANCE", "weight_pct": 20.0},
        {"symbol": "AAPL", "weight_pct": 20.0},
        {"symbol": "NIFTY50_INDEX", "weight_pct": 20.0},
        {"symbol": "GOLD_SGB", "weight_pct": 20.0},
        {"symbol": "USDINR", "weight_pct": 10.0},
        {"symbol": "BTC", "weight_pct": 10.0},
    ]
    symbols = [it["symbol"] for it in items_spec]
    weights_dict = {it["symbol"]: it["weight_pct"] for it in items_spec}
    initial_amount = 100000.0

    db_assets = {a.symbol: a for a in db.query(Asset).filter(Asset.symbol.in_(symbols)).all()}
    allow_frac_map = {s: db_assets[s].allow_fractional for s in symbols if s in db_assets}

    dates, mat, ann_days = get_asset_prices_data(symbols, db, base_currency="INR")
    sim_res = compute_portfolio_simulation(
        dates=dates,
        symbols=symbols,
        prices_matrix=mat,
        weights_dict=weights_dict,
        initial_amount=initial_amount,
        annualization_days=ann_days,
        allow_fractional_map=allow_frac_map,
    )
    m = sim_res["metrics"]

    default_p = VirtualPortfolio(
        name="Global 6-Asset Balanced Portfolio",
        description="Unified multi-asset baseline spanning Indian Stocks, US Stocks, Mutual Funds, Gold, Forex, and Crypto.",
        initial_amount=initial_amount,
        currency="INR",
        expected_cagr=m["expected_cagr"],
        annualized_volatility=m["annualized_volatility"],
        sharpe_ratio=m["sharpe_ratio"],
        max_drawdown=m["max_drawdown"],
        var_95=m["var_95"],
        diversification_score=m["diversification_score"],
        risk_category=m["risk_category"],
    )
    db.add(default_p)
    db.flush()

    for it in items_spec:
        sym = it["symbol"]
        asset = db_assets[sym]
        price_in_inr = asset.current_price * asset.fx_rate_to_inr
        alloc_amt = (it["weight_pct"] / 100.0) * initial_amount
        ur = compute_units_and_residual(alloc_amt, price_in_inr, allow_fractional=asset.allow_fractional)
        db.add(
            PortfolioItem(
                portfolio_id=default_p.id,
                symbol=sym,
                weight_pct=it["weight_pct"],
                allocated_amount=round(alloc_amt, 2),
                units=round(ur["units"], 6),
            )
        )
    db.commit()


def ensure_default_time_activities(db: Session):
    from .models import TimeActivity
    from .services.time_roi_engine import SEED_TIME_ACTIVITIES

    if db.query(TimeActivity).count() > 0:
        return

    for item in SEED_TIME_ACTIVITIES:
        db.add(
            TimeActivity(
                name=item["name"],
                hours=item["hours"],
                output_count=item["output_count"],
                output_unit=item["output_unit"],
                is_productive=bool(item["output_count"] > 0),
                color=item["color"],
            )
        )
    db.commit()


DEFAULT_WATCHLIST_SYMBOLS = ["RELIANCE", "AAPL", "GOLD_SGB", "BTC"]


def ensure_default_watchlist(db: Session):
    from .models import WatchlistItem

    if db.query(WatchlistItem).count() > 0:
        return

    existing_assets = {a.symbol for a in db.query(Asset).all()}
    for sym in DEFAULT_WATCHLIST_SYMBOLS:
        if sym in existing_assets:
            db.add(WatchlistItem(symbol=sym))
    db.commit()
