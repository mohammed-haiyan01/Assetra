import json
import numpy as np
from datetime import datetime, timedelta
from sqlalchemy import text
from sqlalchemy.orm import Session
from .models import Asset, HistoricalPrice, VirtualPortfolio, PortfolioItem
from .services.quant_engine import compute_asset_metrics

USD_TO_INR_BENCHMARK = 84.20

SEED_ASSETS = [
    # 1. INDIAN STOCKS
    {
        "symbol": "RELIANCE",
        "name": "Reliance Industries Ltd",
        "category": "Indian Stocks",
        "current_price": 2980.50,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "Adj. Close Price",
        "unit_label": "Shares",
        "market_calendar": "NSE/BSE (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Moderate",
        "description": "India's largest conglomerate spanning petrochemicals, telecom (Jio), retail, and new energy. Prices reflect corporate-action-adjusted synthetic close.",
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

    # 2. US STOCKS
    {
        "symbol": "AAPL",
        "name": "Apple Inc.",
        "category": "US Stocks",
        "current_price": 228.50,
        "currency": "USD",
        "fx_rate_to_inr": USD_TO_INR_BENCHMARK,
        "price_label": "Adj. Close (USD)",
        "unit_label": "Shares",
        "market_calendar": "NASDAQ (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Moderate",
        "description": "Global consumer technology leader known for iPhone, Mac, Services ecosystem, and massive free cash flow. Quoted in USD; converted via USD/INR in INR portfolios.",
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
        "fx_rate_to_inr": USD_TO_INR_BENCHMARK,
        "price_label": "Adj. Close (USD)",
        "unit_label": "Shares",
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
        "fx_rate_to_inr": USD_TO_INR_BENCHMARK,
        "price_label": "Adj. Close (USD)",
        "unit_label": "Shares",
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
        "name": "Sovereign Gold / 24K Bullion",
        "category": "Gold",
        "current_price": 7250.00,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "Benchmark Price (/g)",
        "unit_label": "Grams",
        "market_calendar": "Bullion/MCX (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Low",
        "description": "24K physical gold benchmark priced per gram. Acts as a traditional crisis hedge, currency-depreciation shield, and low-correlation portfolio stabilizer.",
        "market_cap_or_aum": "Sovereign Guaranteed",
        "expense_or_pe": "Coupon: 2.50% p.a.",
        "asset_metadata": {"purity": "999.9 (24 Karat)", "pricing_unit": "INR per 1 Gram", "benchmark": "IBJA 24K Gold", "sovereign_coupon": "2.5% Semi-Annual"},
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
        "market_calendar": "NSE ETF (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Low",
        "description": "Exchange-traded gold fund offering dematerialized liquidity and fractional tracking of physical 995-purity spot gold.",
        "market_cap_or_aum": "₹14,200 Cr AUM",
        "expense_or_pe": "Expense: 0.52%",
        "asset_metadata": {"underlying": "Physical Gold (0.01g/unit)", "expense_ratio": "0.52%", "tracking_error": "0.18%", "exchange": "NSE"},
        "base_annual_return": 0.105,
        "base_annual_vol": 0.115,
    },

    # 4. MUTUAL FUNDS
    {
        "symbol": "NIFTY50_INDEX",
        "name": "Nifty 50 Index Mutual Fund",
        "category": "Mutual Funds",
        "current_price": 245.50,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "NAV",
        "unit_label": "MF Units",
        "market_calendar": "AMFI NAV (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Moderate",
        "description": "Passive index fund replicating the benchmark Nifty 50 TRI across India's top 50 blue-chip companies. Priced via daily End-of-Day NAV.",
        "market_cap_or_aum": "₹28,500 Cr AUM",
        "expense_or_pe": "TER: 0.15%",
        "asset_metadata": {"fund_category": "Large-Cap Index", "expense_ratio": "0.15%", "exit_load": "Nil", "benchmark": "NIFTY 50 TRI"},
        "base_annual_return": 0.145,
        "base_annual_vol": 0.15,
    },
    {
        "symbol": "PARAG_PARIKH_FLEXI",
        "name": "Parag Parikh Flexi Cap Fund",
        "category": "Mutual Funds",
        "current_price": 78.40,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "NAV",
        "unit_label": "MF Units",
        "market_calendar": "AMFI NAV (252d)",
        "trading_days_per_year": 252,
        "risk_level": "Moderate",
        "description": "Value-oriented flexi-cap mutual fund allocating across Indian large/mid-cap equities and select global technology stocks.",
        "market_cap_or_aum": "₹65,000 Cr AUM",
        "expense_or_pe": "TER: 0.65%",
        "asset_metadata": {"fund_category": "Flexi-Cap Value", "expense_ratio": "0.65%", "exit_load": "2% (<365 days)", "benchmark": "NIFTY 500 TRI"},
        "base_annual_return": 0.175,
        "base_annual_vol": 0.16,
    },
    {
        "symbol": "HDFC_MIDCAP",
        "name": "HDFC Mid-Cap Opportunities Fund",
        "category": "Mutual Funds",
        "current_price": 164.20,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "NAV",
        "unit_label": "MF Units",
        "market_calendar": "AMFI NAV (252d)",
        "trading_days_per_year": 252,
        "risk_level": "High",
        "description": "Actively managed mid-cap equity mutual fund focused on emerging industrial, financial, and healthcare leaders.",
        "market_cap_or_aum": "₹62,000 Cr AUM",
        "expense_or_pe": "TER: 0.78%",
        "asset_metadata": {"fund_category": "Mid-Cap Equity", "expense_ratio": "0.78%", "exit_load": "1% (<365 days)", "benchmark": "NIFTY Midcap 150 TRI"},
        "base_annual_return": 0.22,
        "base_annual_vol": 0.21,
    },

    # 5. FOREX / CURRENCY PAIRS
    {
        "symbol": "USDINR",
        "name": "US Dollar / Indian Rupee",
        "category": "Forex",
        "current_price": 84.20,
        "currency": "INR",
        "fx_rate_to_inr": 1.0,
        "price_label": "Exchange Rate",
        "unit_label": "USD",
        "market_calendar": "Forex 24x5 (260d)",
        "trading_days_per_year": 260,
        "risk_level": "Low",
        "description": "Spot exchange rate representing 1 US Dollar in Indian Rupees. Useful for currency diversification and macro hedging.",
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
        "fx_rate_to_inr": USD_TO_INR_BENCHMARK,
        "price_label": "Exchange Rate",
        "unit_label": "GBP",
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

    # 6. CRYPTOCURRENCIES
    {
        "symbol": "BTC",
        "name": "Bitcoin (BTC)",
        "category": "Cryptocurrencies",
        "current_price": 69480.00,
        "currency": "USD",
        "fx_rate_to_inr": USD_TO_INR_BENCHMARK,
        "price_label": "Spot Price (USD)",
        "unit_label": "BTC",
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
        "fx_rate_to_inr": USD_TO_INR_BENCHMARK,
        "price_label": "Spot Price (USD)",
        "unit_label": "ETH",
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
        "fx_rate_to_inr": USD_TO_INR_BENCHMARK,
        "price_label": "Spot Price (USD)",
        "unit_label": "SOL",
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
    """
    if end_date is None:
        end_date = datetime(2026, 12, 2)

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

    decimals = 4 if asset_info["current_price"] < 5 else 2
    history_records = []
    prev_p = prices[0]
    for i in range(trading_days):
        p = round(float(prices[i]), decimals)
        d_ret = round(float((p - prev_p) / max(prev_p, 1e-8)), 4) if i > 0 else 0.0
        history_records.append({
            "symbol": asset_info["symbol"],
            "date": date_list[i],
            "close_price": p,
            "daily_return": d_ret
        })
        prev_p = p

    return history_records


def ensure_schema_upgraded(engine):
    """Safely inspects SQLite columns on assets table; upgrades schema if running over v1 DB."""
    with engine.connect() as conn:
        res = conn.execute(text("PRAGMA table_info(assets)")).fetchall()
        existing_cols = {row[1] for row in res}
        needed_cols = {"fx_rate_to_inr", "price_label", "unit_label", "market_calendar", "trading_days_per_year", "asset_metadata", "data_source_label"}
        if existing_cols and not needed_cols.issubset(existing_cols):
            print("Upgrading SQLite asset schema to multi-asset v2...")
            conn.execute(text("DROP TABLE IF EXISTS historical_prices"))
            conn.execute(text("DROP TABLE IF EXISTS assets"))
            conn.commit()


def seed_database_if_empty(db: Session):
    """
    Populates all 6 asset classes with native market calendars & calibrated NumPy metrics.
    Also refreshes assets if old 'Stocks' / 'Currencies' categories are detected.
    """
    existing = db.query(Asset).all()
    categories_present = {a.category for a in existing}
    required_categories = {"Indian Stocks", "US Stocks", "Gold", "Mutual Funds", "Forex", "Cryptocurrencies"}

    if len(existing) > 0 and required_categories.issubset(categories_present):
        return

    if len(existing) > 0:
        print("Re-seeding assets for full 6-asset-class support...")
        db.query(HistoricalPrice).delete()
        db.query(Asset).delete()
        db.commit()

    print("Seeding database with 6 multi-asset classes...")
    all_history_objects = []

    for asset_dict in SEED_ASSETS:
        history = generate_historical_prices_for_asset(asset_dict)
        price_list = [h["close_price"] for h in history]
        trading_days = asset_dict.get("trading_days_per_year", 252)
        metrics = compute_asset_metrics(price_list, trading_days_per_year=trading_days)

        chg_24h = round(((history[-1]["close_price"] - history[-2]["close_price"]) / max(history[-2]["close_price"], 1e-8)) * 100.0, 2) if len(history) > 1 else 0.0

        asset_obj = Asset(
            symbol=asset_dict["symbol"],
            name=asset_dict["name"],
            category=asset_dict["category"],
            current_price=asset_dict["current_price"],
            currency=asset_dict["currency"],
            fx_rate_to_inr=asset_dict.get("fx_rate_to_inr", 1.0),
            price_label=asset_dict.get("price_label", "Market Price"),
            unit_label=asset_dict.get("unit_label", "Shares"),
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
            data_source_label="Synthetic / Demo Educational Dataset",
            is_simulated=True
        )
        db.add(asset_obj)

        for h in history:
            all_history_objects.append(HistoricalPrice(
                symbol=asset_dict["symbol"],
                date=h["date"],
                close_price=h["close_price"],
                daily_return=h["daily_return"]
            ))

    db.commit()
    db.bulk_save_objects(all_history_objects)
    db.commit()
    print(f"Multi-asset seeding complete: {len(SEED_ASSETS)} assets across 6 asset classes, {len(all_history_objects)} price records.")


def ensure_default_portfolio(db: Session):
    """Creates a baseline multi-asset portfolio spanning all 6 asset classes if none exists."""
    if db.query(VirtualPortfolio).count() > 0:
        return

    from .routers.risk import get_asset_prices_data
    from .services.quant_engine import compute_portfolio_simulation

    items_spec = [
        {"symbol": "RELIANCE", "weight_pct": 20.0},        # Indian Stock
        {"symbol": "AAPL", "weight_pct": 20.0},            # US Stock
        {"symbol": "NIFTY50_INDEX", "weight_pct": 20.0},   # Mutual Fund
        {"symbol": "GOLD_SGB", "weight_pct": 20.0},        # Gold
        {"symbol": "USDINR", "weight_pct": 10.0},          # Forex
        {"symbol": "BTC", "weight_pct": 10.0},             # Crypto
    ]
    symbols = [it["symbol"] for it in items_spec]
    weights_dict = {it["symbol"]: it["weight_pct"] for it in items_spec}
    initial_amount = 100000.0

    dates, mat, ann_days = get_asset_prices_data(symbols, db, base_currency="INR")
    sim_res = compute_portfolio_simulation(
        dates=dates,
        symbols=symbols,
        prices_matrix=mat,
        weights_dict=weights_dict,
        initial_amount=initial_amount,
        annualization_days=ann_days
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
        risk_category=m["risk_category"]
    )
    db.add(default_p)
    db.flush()

    db_assets = {a.symbol: a for a in db.query(Asset).filter(Asset.symbol.in_(symbols)).all()}
    for it in items_spec:
        sym = it["symbol"]
        asset = db_assets[sym]
        price_in_inr = asset.current_price * asset.fx_rate_to_inr
        alloc_amt = (it["weight_pct"] / 100.0) * initial_amount
        units = alloc_amt / max(price_in_inr, 1e-8)
        db.add(PortfolioItem(
            portfolio_id=default_p.id,
            symbol=sym,
            weight_pct=it["weight_pct"],
            allocated_amount=round(alloc_amt, 2),
            units=round(units, 6)
        ))
    db.commit()
