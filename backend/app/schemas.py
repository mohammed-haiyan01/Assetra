from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any
from datetime import datetime

class HistoricalPricePoint(BaseModel):
    date: str
    close_price: float
    daily_return: float = 0.0
    data_source: str = "synthetic"

class AssetBase(BaseModel):
    symbol: str
    name: str
    category: str
    current_price: float
    currency: str = "INR"
    fx_rate_to_inr: float = 1.0
    price_in_inr: float = 0.0
    price_label: str = "Market Price"
    unit_label: str = "Shares"
    allow_fractional: bool = True
    market_calendar: str = "NSE/BSE (252d)"
    trading_days_per_year: int = 252
    risk_level: str
    description: str
    volatility_1y: float
    cagr_3y: float
    sharpe_ratio: float
    max_drawdown: float
    change_24h_pct: float = 0.0
    market_cap_or_aum: Optional[str] = None
    expense_or_pe: Optional[str] = None
    asset_metadata: Dict[str, Any] = {}
    data_source: str = "synthetic"
    source_provider: str = "Synthetic GBM"
    data_source_label: str = "Demo data (Synthetic Educational Dataset)"
    is_simulated: bool = True

class AssetResponse(AssetBase):
    id: int

    class Config:
        from_attributes = True

class AssetDetailResponse(AssetResponse):
    historical_prices: List[HistoricalPricePoint] = []

class PortfolioAllocationItem(BaseModel):
    symbol: str
    weight_pct: float = Field(..., ge=0.0, le=100.0, description="Allocation percentage between 0 and 100")

class PortfolioSimulationRequest(BaseModel):
    name: str = "My Multi-Asset Virtual Portfolio"
    description: Optional[str] = ""
    initial_amount: float = Field(10000.0, gt=0, description="Virtual investment capital in base currency")
    currency: str = "INR"
    items: List[PortfolioAllocationItem]

class PortfolioItemDetail(BaseModel):
    symbol: str
    name: str
    category: str
    weight_pct: float
    allocated_amount: float
    native_price: float
    native_currency: str
    fx_rate_to_inr: float
    price_in_base: float
    unit_label: str
    allow_fractional: bool = True
    price_label: str
    units: float
    cash_residual: float = 0.0
    simulated_current_value: float = 0.0
    profit_loss_amount: float = 0.0
    profit_loss_pct: float = 0.0
    data_source: str = "synthetic"
    risk_level: str

class BacktestPoint(BaseModel):
    date: str
    portfolio_value: float
    benchmark_value: float

class PortfolioMetrics(BaseModel):
    expected_cagr: float
    annualized_volatility: float
    sharpe_ratio: float
    max_drawdown: float
    var_95: float
    diversification_score: float
    risk_category: str
    total_value: float
    total_pnl_amount: float = 0.0
    total_pnl_pct: float = 0.0
    herfindahl_index: float

class PortfolioSimulationResponse(BaseModel):
    id: Optional[int] = None
    name: str
    description: Optional[str] = ""
    initial_amount: float
    currency: str
    metrics: PortfolioMetrics
    allocations: List[PortfolioItemDetail]
    category_breakdown: Dict[str, float]
    backtest_series: List[BacktestPoint]
    has_synthetic_data: bool = True
    ai_interpretation: Optional[str] = None
    created_at: Optional[datetime] = None

class RiskAnalyzePortfolioRequest(BaseModel):
    initial_amount: float = 10000.0
    currency: str = "INR"
    items: List[PortfolioAllocationItem]

class AssetContribution(BaseModel):
    symbol: str
    name: str
    category: str
    weight_pct: float
    risk_contribution_pct: float
    volatility_individual: float
    cagr_individual: float
    data_source: str = "synthetic"

class CorrelationMatrixResponse(BaseModel):
    symbols: List[str]
    matrix: List[List[float]]

class PortfolioRiskAnalysisResponse(BaseModel):
    metrics: PortfolioMetrics
    concentration_level: str
    herfindahl_index: float
    var_95_amount: float
    asset_contributions: List[AssetContribution]
    correlation_matrix: CorrelationMatrixResponse
    has_synthetic_data: bool = True
    risk_explanation: str

class ScenarioCompareRequest(BaseModel):
    title: str = "Portfolio Strategy Comparison"
    portfolio_a_name: str = "Portfolio A (Balanced / Defensive)"
    portfolio_a_amount: float = 10000.0
    portfolio_a_items: List[PortfolioAllocationItem]
    
    portfolio_b_name: str = "Portfolio B (Growth / Aggressive)"
    portfolio_b_amount: float = 10000.0
    portfolio_b_items: List[PortfolioAllocationItem]

class ScenarioCompareMetricDiff(BaseModel):
    metric: str
    label: str
    portfolio_a_value: float
    portfolio_b_value: float
    difference: float
    better_portfolio: Optional[str]
    explanation: str

class ScenarioCompareResponse(BaseModel):
    title: str
    portfolio_a: PortfolioSimulationResponse
    portfolio_b: PortfolioSimulationResponse
    metric_comparisons: List[ScenarioCompareMetricDiff]
    performance_overlay: List[Dict[str, Any]]
    comparative_analysis: str
    educational_takeaways: List[str]

class AIChatRequest(BaseModel):
    question: str
    conversation_id: Optional[int] = None
    portfolio_id: Optional[int] = None
    portfolio_context: Optional[Dict[str, Any]] = None
    scenario_context: Optional[Dict[str, Any]] = None
    asset_context: Optional[str] = None


class AIMessageItem(BaseModel):
    id: int
    role: str
    content: str
    mode: str = "offline"
    provider: Optional[str] = None
    model: Optional[str] = None
    concepts: List[str] = []
    followups: List[str] = []
    created_at: Optional[datetime] = None


class AIConversationSummary(BaseModel):
    id: int
    title: str
    message_count: int = 0
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class AIConversationDetail(BaseModel):
    id: int
    title: str
    messages: List[AIMessageItem] = []
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class AIChatResponse(BaseModel):
    conversation_id: Optional[int] = None
    answer: str
    mode: str = "offline"
    provider: str = "offline"
    model: Optional[str] = None
    educational_concepts: List[str] = []
    suggested_followups: List[str] = []
    disclaimer: str = "Assetra provides educational and simulated insights, not guaranteed investment advice."


class TimeActivityCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    hours: float = Field(..., gt=0, le=168)
    output_count: float = Field(0.0, ge=0.0)
    output_unit: str = Field("tasks", min_length=1, max_length=30)
    color: Optional[str] = "#10B981"


class TimeActivityUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=80)
    hours: Optional[float] = Field(None, gt=0, le=168)
    output_count: Optional[float] = Field(None, ge=0.0)
    output_unit: Optional[str] = Field(None, min_length=1, max_length=30)
    color: Optional[str] = None


class TimeActivityComputed(BaseModel):
    id: int
    name: str
    hours: float
    output_count: float
    output_unit: str
    output_per_hour: float
    time_share_pct: float
    is_productive: bool
    color: str


class TimeROISummary(BaseModel):
    total_hours: float
    productive_hours: float
    non_productive_hours: float
    time_roi_pct: float
    total_output: float
    overall_output_per_hour: float
    disclaimer: str = "Time ROI is a simplified productivity metric and does not represent financial return."


class WeeklyTrendPoint(BaseModel):
    day: str
    productive_hours: float
    non_productive_hours: float
    total_hours: float
    output_count: float
    time_roi_pct: float


class TimeROIDashboardResponse(BaseModel):
    activities: List[TimeActivityComputed]
    summary: TimeROISummary
    top_productive_activities: List[TimeActivityComputed]
    low_output_activities: List[TimeActivityComputed]
    weekly_trend: List[WeeklyTrendPoint]
    ai_insight: str
