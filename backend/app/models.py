from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship
from datetime import datetime, timezone
from .database import Base

class Asset(Base):
    __tablename__ = "assets"

    id = Column(Integer, primary_key=True, index=True)
    symbol = Column(String(30), unique=True, index=True, nullable=False)
    name = Column(String(100), nullable=False)
    # 6 asset classes: Indian Stocks, US Stocks, Gold, Mutual Funds, Forex, Cryptocurrencies
    category = Column(String(50), index=True, nullable=False)
    current_price = Column(Float, nullable=False)
    currency = Column(String(10), default="INR")  # Native currency: INR or USD
    fx_rate_to_inr = Column(Float, default=1.0)    # Dynamic spot conversion rate to INR
    price_label = Column(String(40), default="Market Price")
    unit_label = Column(String(30), default="Shares")
    allow_fractional = Column(Boolean, default=True)
    market_calendar = Column(String(50), default="NSE/BSE (252d)")
    trading_days_per_year = Column(Integer, default=252)  # 252 (Stocks/MF/Gold), 260 (Forex), 365 (Crypto)
    risk_level = Column(String(20), nullable=False)
    description = Column(Text, nullable=False)
    volatility_1y = Column(Float, nullable=False)
    cagr_3y = Column(Float, nullable=False)
    sharpe_ratio = Column(Float, nullable=False)
    max_drawdown = Column(Float, nullable=False)
    change_24h_pct = Column(Float, default=0.0)
    market_cap_or_aum = Column(String(50), nullable=True)
    expense_or_pe = Column(String(50), nullable=True)
    asset_metadata = Column(Text, nullable=True)
    data_source = Column(String(20), default="synthetic")  # "real" or "synthetic"
    source_provider = Column(String(60), default="Synthetic GBM")
    data_source_label = Column(String(120), default="Demo data (Synthetic Educational Dataset)")
    is_simulated = Column(Boolean, default=True)

    historical_prices = relationship("HistoricalPrice", back_populates="asset", cascade="all, delete-orphan")


class HistoricalPrice(Base):
    __tablename__ = "historical_prices"

    id = Column(Integer, primary_key=True, index=True)
    symbol = Column(String(30), ForeignKey("assets.symbol"), index=True, nullable=False)
    date = Column(String(10), index=True, nullable=False)  # YYYY-MM-DD
    close_price = Column(Float, nullable=False)
    daily_return = Column(Float, default=0.0)
    data_source = Column(String(20), default="synthetic")  # "real" or "synthetic"

    asset = relationship("Asset", back_populates="historical_prices")


class VirtualPortfolio(Base):
    __tablename__ = "virtual_portfolios"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)
    initial_amount = Column(Float, default=10000.0)
    currency = Column(String(10), default="INR")
    created_at = Column(DateTime, default=datetime.utcnow)

    expected_cagr = Column(Float, default=0.0)
    annualized_volatility = Column(Float, default=0.0)
    sharpe_ratio = Column(Float, default=0.0)
    max_drawdown = Column(Float, default=0.0)
    var_95 = Column(Float, default=0.0)
    diversification_score = Column(Float, default=0.0)
    risk_category = Column(String(40), default="Balanced (Moderate Risk)")

    items = relationship("PortfolioItem", back_populates="portfolio", cascade="all, delete-orphan")


class PortfolioItem(Base):
    __tablename__ = "portfolio_items"

    id = Column(Integer, primary_key=True, index=True)
    portfolio_id = Column(Integer, ForeignKey("virtual_portfolios.id"), nullable=False)
    symbol = Column(String(30), nullable=False)
    weight_pct = Column(Float, nullable=False)
    allocated_amount = Column(Float, default=0.0)
    units = Column(Float, default=0.0)

    portfolio = relationship("VirtualPortfolio", back_populates="items")


class SavedScenarioComparison(Base):
    __tablename__ = "scenario_comparisons"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(120), nullable=False)
    portfolio_a_name = Column(String(80), default="Portfolio A")
    portfolio_b_name = Column(String(80), default="Portfolio B")
    portfolio_a_data = Column(Text, nullable=False)
    portfolio_b_data = Column(Text, nullable=False)
    comparison_summary = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class TimeActivity(Base):
    __tablename__ = "time_activities"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(80), nullable=False)
    hours = Column(Float, nullable=False)
    output_count = Column(Float, nullable=False, default=0.0)
    output_unit = Column(String(30), nullable=False, default="tasks")
    is_productive = Column(Boolean, nullable=True)
    color = Column(String(20), default="#10B981")
    created_at = Column(DateTime, default=datetime.utcnow)


class AIConversation(Base):
    __tablename__ = "ai_conversations"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(140), nullable=False, default="New Conversation")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    messages = relationship(
        "AIMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="AIMessage.id.asc()",
    )


class AIMessage(Base):
    __tablename__ = "ai_messages"

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(Integer, ForeignKey("ai_conversations.id"), index=True, nullable=False)
    role = Column(String(20), nullable=False)  # "user" or "assistant"
    content = Column(Text, nullable=False)
    mode = Column(String(20), default="offline")  # "openrouter" or "offline"
    concepts_json = Column(Text, default="[]")
    followups_json = Column(Text, default="[]")
    created_at = Column(DateTime, default=datetime.utcnow)

    conversation = relationship("AIConversation", back_populates="messages")


class WatchlistItem(Base):
    __tablename__ = "watchlist_items"

    id = Column(Integer, primary_key=True, index=True)
    symbol = Column(String(30), unique=True, index=True, nullable=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))


class SavedPlan(Base):
    __tablename__ = "saved_plans"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(140), nullable=False)
    amount_inr = Column(Float, nullable=False)
    risk_level = Column(String(20), nullable=False)
    years = Column(Integer, nullable=False)
    original_plan_json = Column(Text, nullable=False)
    edited_plan_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
