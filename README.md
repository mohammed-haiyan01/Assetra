# Assetra — Multi-Asset Financial Analysis & Investment Simulation Platform

> **LEARN → ANALYZE → SIMULATE → UNDERSTAND**  
> An educational financial analytics, portfolio simulation, and Time ROI workbench designed for students and retail learners across **18 real-market assets in 6 asset classes** with **~5 years of historical data** — with zero real money, zero brokerage order execution, and clear non-advisory guardrails.

For a full code-verified engineering, data, formula, ML, security, and claims audit, see [`docs/PROJECT_REPORT.md`](docs/PROJECT_REPORT.md).

---

## Important Educational Disclaimers & Guardrails

- **No Real Money:** Assetra does not accept, hold, or transfer real currency or crypto.
- **No Trade Execution:** No buy/sell orders are placed on any exchange or brokerage.
- **Not Investment Advice:** Assetra is not registered under SEBI, SEC, or FCA. Plan rules, backtests, and AI tutor explanations are strictly educational.
- **No Guaranteed Returns:** Historical CAGR (`past data`) and bootstrap outcome ranges (`p10`/`p50`/`p90`) are hypothetical and never predict future performance.
- **Honest Data Labeling:** Historical database series are labeled **`Real data`** (fetched from public `yfinance` and AMFI `mfapi.in` endpoints, or `Demo data` if synthetic fallback is active), while live quote tickers distinguish **`Live`** (`< 5s` public Coinbase Exchange WebSocket for crypto), **`Delayed`** (`30s`-cached `yfinance`/REST polls), **`Market closed`**, and **`NAV updated daily`** (AMFI Mutual Funds).

---

## Tech Stack

| Layer | Technologies | Role |
| :--- | :--- | :--- |
| **Frontend** | React 18, React Router 7, Tailwind CSS, Vite | Dark-green (`#07110D`) / Emerald (`#10B981`) / Purple (`#7C3AED`) SPA with push-to-expand desktop sidebar & mobile drawer |
| **Charts & Icons** | Recharts, Lucide React | Debounced resize charts, 1D intraday & 5Y candlesticks, allocation donuts, risk & cluster plots |
| **Backend API** | Python 3.10+, FastAPI, Uvicorn, Pydantic | REST APIs, SSE live quote / plan / AI streams, OpenAPI docs at `/docs` |
| **Quant, Plan & ML** | NumPy, Pandas, scikit-learn | Arithmetic-return CAGR/Volatility/Sharpe/MDD/VaR/HHI, rule-based Personalized Plan + bootstrap, K-Means (`k=3`), walk-forward Ridge volatility |
| **Database** | SQLite, SQLAlchemy (`backend/assetra.db`) | 10 tables covering 18 assets, ~5Y `historical_prices`, portfolios, plans, watchlist, AI chats, and Time ROI activities |
| **AI Layer** | OpenRouter (`OPENROUTER_API_KEY`, `OPENROUTER_MODEL`) + Offline Engine | Portfolio- & Time-ROI-grounded educational tutor with automatic Offline fallback |

---

## Key Features & Views (12 Sidebar Pages + Consent Gate & Local Sign-In)

1. **Advisory Consent Gate & Optional Learner Sign-In (`/login`):** Mandatory 3-checkbox educational & data-transparency consent before entering `/dashboard`. Optional client-side learner profile stored in `localStorage` only.
2. **Executive Financial Dashboard (`/dashboard`):** **Beginner** (5 core essentials) vs **Detailed** toggle, status chips (`Good` / `Okay` / `Watch out`), `(i)` tooltips, Backtest vs Today's value comparison, SQLite Watchlist, and historical equity curve vs equal-weight benchmark.
3. **Personalized Educational Plan (`/plan`):** Validates virtual capital (`₹1,000+`), risk tier (`Low`, `Moderate`, `High`), and horizon (`1–10` years). Streams 6 real generation stages, enforces a `35%` single-asset cap and crypto tier caps (`0%` / `5%` / `10%`), excludes Forex by default (allowed via manual Swap/Add), handles whole-share Indian stock affordability, computes a 600-path 5-day block bootstrap outcome range, and persists saved plans in SQLite with Remove / Swap / Add & Open in Simulator.
4. **Explore Assets (`/assets`):** Covers all **18 assets across 6 asset classes** with search, category filters, Watchlist pinning, pluggable quote streaming via SSE (`/api/quotes/stream`), and interactive `1D` (`5m` intraday) to `5Y` Line/Candlestick modals.
5. **Portfolio Simulator (`/simulator`):** Build custom `INR` or `USD` portfolios by percentage weight or currency amount, enforcing whole-unit rounding (`allow_fractional=False` on NSE equities & `GOLDBEES`) and leftover cash residuals.
6. **Scenario Comparison (`/scenarios`):** Side-by-side Portfolio A vs Portfolio B backtests, metric deltas, and curated presets.
7. **Quantitative Risk Analysis (`/risk`):** Multi-calendar (`252` / `260` / `365`) LOCF price alignment, Euler marginal risk contributions, VaR (95% 1-Day), HHI diversification, and Pearson correlation heatmap.
8. **Time ROI (`/time-roi`) & Productivity (`/productivity`):** SQLite-backed activity tracker (`productive_hours / total_hours × 100`), output/hour analytics, 7-day trend, and an educational SIP compounding tab.
9. **ML Insights (`/ml-insights`):** K-Means risk clustering on 4 features (`silhouette` evaluated `k=2..6`, `k=3` fixed for tiers) and expanding-window chronological Ridge volatility forecast vs Naive persistence across all 18 assets.
10. **AI Assistant (`/assistant`):** Streams responses from **OpenRouter** (`POST https://openrouter.ai/api/v1/chat/completions`, `stream=true`) grounded in active SQLite portfolio metrics, real asset descriptions (clarifying `GOLD_SGB` is a 24K COMEX × USD/INR benchmark, not an actual Sovereign Gold Bond), and Time ROI data. Falls back automatically to the word-boundary-safe Offline engine on missing config or HTTP 401/403/404/429/timeout/empty errors. Includes a hideable conversation drawer (`Clear all` + SQLite history).
11. **Financial Learning (`/learning`) & Settings (`/settings`):** Guided asset-class study cards, quant formula cards, 6-class Pluggable Price Provider diagnostics, Market Data Refresh, and optional Indian broker daily-token session (in-memory skeleton).

---

## Data Coverage (18 Assets Across 6 Classes, ~5 Years)

| Asset Class | Symbols | Historical Source | Calendar (`T_ann`) | Units | Live Quote Behavior |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **Indian Stocks** | `RELIANCE`, `TCS`, `INFY`, `HDFCBANK` | `yfinance` (`.NS`) | `252` | Whole | `yfinance` (`Delayed`; optional Upstox/Angel One env skeleton) |
| **US Stocks** | `AAPL`, `MSFT`, `NVDA` | `yfinance` | `252` | Fractional | `yfinance` (`Delayed`; optional Finnhub/Alpaca WS if keyed) |
| **Gold** | `GOLD_SGB`, `GOLD_BEES` | `yfinance` (`GC=F × INR=X / 31.1035g`, `GOLDBEES.NS`) | `252` | Frac (`GOLD_SGB`), Whole (`GOLD_BEES`) | `yfinance` (`Delayed`; `GOLD_SGB` is a 24K benchmark, not an SGB) |
| **Mutual Funds** | `NIFTY50_INDEX`, `PARAG_PARIKH_FLEXI`, `HDFC_MIDCAP` | AMFI `mfapi.in` | `252` | Fractional | Static `NAV updated daily` (`animate=False`) |
| **Forex** | `USDINR`, `EURINR`, `GBPUSD` | `yfinance` spot pairs | `260` | Fractional | `yfinance` (`Delayed`; optional Twelve Data WS if keyed) |
| **Cryptocurrencies** | `BTC`, `ETH`, `SOL` | `yfinance` (`-USD`) + CoinGecko fallback | `365` | Fractional | Public Coinbase Exchange WebSocket (`0s` cache, `Live < 5s`) + polling fallback |

---

## Quantitative Formulas

Daily asset returns use **simple arithmetic returns** $r_t = (P_t - P_{t-1}) / P_{t-1}$ (scaled by native calendar $T_{\text{ann}} \in \{252, 260, 365\}$; mixed portfolios align via LOCF in `risk.py`):

- **Historical CAGR:** $((V_{\text{end}} / V_{\text{start}})^{1 / \max(N / T_{\text{ann}},\, 0.1)} - 1) \times 100$
- **Annualized Volatility:** $\text{std}_{\text{sample}}(r, \text{ddof}=1) \times \sqrt{T_{\text{ann}}} \times 100$ (portfolio via $\sqrt{\mathbf{w}^\top (\Sigma_{\text{daily}} T_{\text{ann}}) \mathbf{w}}$)
- **Sharpe Ratio:** $((\text{CAGR}/100) - 0.065) / \max(\sigma_{\text{ann}}/100, 10^{-4})$
- **1-Day VaR (95%):** $-\text{Percentile}_{5\%}(r_p) \times 100$
- **HHI Concentration:** $\sum_i w_i^2$, normalized into a `0–100` Diversification Score

---

## Installation & Running Locally (Windows)

### Prerequisites
- **Python 3.10+**
- **Node.js 18+** (use `npm.cmd` / `npx.cmd` in PowerShell if `.ps1` script execution is restricted)

### Setup & Launch

```powershell
# 1. Install backend dependencies
cd backend
python -m pip install -r requirements.txt

# 2. (Optional) Configure environment variables — copy template, never commit .env
copy .env.example .env

# 3. Install frontend dependencies & build production static bundle
cd ..\frontend
npm.cmd install
npm.cmd run build

# 4. Run full-stack FastAPI + built React app on http://127.0.0.1:8000
cd ..\backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

You can also launch directly using `start_assetra.bat`. Open `http://127.0.0.1:8000` (Swagger docs at `http://127.0.0.1:8000/docs`).

### Environment Variable Names (`backend/.env.example`, leave blank if unused)
`OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `FINNHUB_API_KEY`, `ALPACA_API_KEY`, `ALPACA_SECRET_KEY`, `UPSTOX_API_KEY`, `UPSTOX_API_SECRET`, `UPSTOX_ACCESS_TOKEN`, `ANGEL_API_KEY`, `ANGEL_CLIENT_CODE`, `TWELVE_DATA_API_KEY`.

### Running Tests

```powershell
# Backend pytest suite (stop uvicorn first if SQLite is locked)
cd backend
python -m pytest -v

# Frontend Playwright E2E suite (requires uvicorn running on http://127.0.0.1:8000)
# Mocks OpenRouter via localhost x-assetra-mock-ai header by default; set LIVE_AI_CHECK=1 for live check
cd frontend
npx.cmd playwright test --reporter=list
```

---

## Known Limitations

- **Client-Side-Only Login & Single-User SQLite:** Learner sign-in uses browser `localStorage` only; all SQLite tables and CORS (`*`) assume single-user local execution.
- **OpenRouter Free-Tier Constraints:** Free models have external rate/daily quotas (HTTP `429`) and may occasionally return empty stream text, triggering automatic Offline fallback.
- **Optional Paid Feeds & Broker Skeleton:** Finnhub/Alpaca, Twelve Data, and Upstox/Angel One providers require external keys; `IndianBrokerProvider.connect()` currently holds credentials and an in-memory daily token as a structural skeleton without an upstream broker WebSocket transport.
- **ML Validation Overlap:** Walk-forward volatility evaluates every 5 trading days over a 21-day target horizon (adjacent test targets overlap by 16 days), and K-Means fixes `k=3` for UI tiers even when higher `k` yields a higher silhouette score.

---

## Educational License
Assetra is educational open-source software created for academic instruction, student demonstrations, and financial literacy.
