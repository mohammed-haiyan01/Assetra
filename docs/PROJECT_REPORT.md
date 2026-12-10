# Assetra — Complete Code-Verified Project Report

> **Audit Scope & Verification Policy:** Every statement, table, formula, file path, symbol name, ML metric, and test count in this report is verified directly against the repository source code (`main` branch at `6672b63`), the live local SQLite database (`backend/assetra.db`), and commands/tests executed on this workspace. Anything that cannot be verified from the code or live execution (for example, external paid-key feeds or live OpenRouter generation under default mocked tests) is explicitly marked **`NOT VERIFIED`**. Zero secrets or `.env` values are included anywhere in this document.

---

## 1. Overview

### What Assetra Does & Who It Is For
**Assetra** (`LEARN → ANALYZE → SIMULATE → UNDERSTAND`) is a local-first educational financial analysis, portfolio simulation, and personal productivity platform designed for **students and retail learners**. It lets users explore multi-asset behavior across **18 assets in 6 asset classes** (Indian Stocks, US Stocks, Gold, Mutual Funds, Forex, and Cryptocurrencies) without real money, live order routing, or financial advice.

### Core Workflow
The central user flow turns three plain inputs into an explainable simulated plan:

$$\text{Amount (₹1,000+)} + \text{Risk Level (Low / Moderate / High)} + \text{Time Horizon (1–10 years)} \longrightarrow \text{Explainable Multi-Asset Plan}$$

Beyond plan generation, users can inspect 5-year historical risk metrics, customize simulated portfolios, compare two hypothetical allocations side by side, watch live-updating prices and 1D/historical charts, track weekly **Time ROI**, review scikit-learn risk clusters and volatility forecasts, and ask an educational **AI Assistant**.

### Exact First Screens a New User Sees
In `frontend/src/App.jsx`, a first-time visitor with empty `localStorage` sees the following exact screen sequence:

1. **Root Redirect (`/` → `/dashboard`):** There is **no separate landing or marketing page**; `/` immediately redirects to `/dashboard` via `<Navigate to="/dashboard" replace />`.
2. **Advisory Consent Gate (`AdvisoryConsentView`):** Because `localStorage.getItem('assetra_consent_accepted')` is not `'true'`, `App.jsx` renders the full-screen **Advisory Consent Gate** *before* the application shell, sidebar, or dashboard can be accessed. All three acknowledgements must be checked before the **"I Understand & Enter Assetra"** button unlocks:
   - *Educational Simulation Sandbox*
   - *No Guaranteed Returns or Financial Advice*
   - *Data Source Transparency* (`yfinance`, `mfapi.in`, `CoinGecko`, plus *Demo data* fallback disclosure)
3. **Dashboard (`/dashboard`, `DashboardView`):** Accepting consent enters the main shell (`EducationalBanner`, `Header`, hover-expandable `Sidebar`, and the seeded default **Balanced Starter Portfolio**, stored in SQLite as `Global 6-Asset Balanced Portfolio`).
4. **Optional Learner Sign-In (`/login`, `LoginView`):** **Consent strictly precedes sign-in.** Sign-in is **optional** (no sign-up flow, no password, and no backend user table). Clicking **Sign In** in `Header.jsx` opens `/login`, which saves `{ name, email, role: "Educational Learner", signedInAt }` purely in `localStorage` (`assetra_user`).

---

## 2. Architecture

### Repository Folder Structure
Every tracked directory and key file from `git ls-files`:

```text
assetra/
├── .gitignore                        # Excludes .env, *.db, *.log, dist, test screenshots & caches
├── README.md                         # Project README (contains several outdated claims — see Claims check)
├── start_assetra.bat                 # Windows one-click launcher starting uvicorn & opening :8000
├── docs/
│   └── PROJECT_REPORT.md             # This code-verified engineering & audit report
├── backend/
│   ├── .env.example                  # Empty env-var template for AI & optional real-time quote keys
│   ├── requirements.txt              # Minimum Python package constraints (note legacy google-genai pin)
│   ├── app/
│   │   ├── main.py                   # FastAPI app, startup seeding, CORS & static frontend/dist serving
│   │   ├── database.py               # SQLAlchemy engine & session factory pointing to backend/assetra.db
│   │   ├── models.py                 # All 10 SQLAlchemy ORM tables
│   │   ├── schemas.py                # Pydantic request/response schemas
│   │   ├── seed_data.py              # Initial market sync, synthetic fallback, starter portfolio & watchlist
│   │   ├── config/
│   │   │   └── plan_rules.py         # Single source of truth for Personalized Plan rules, caps & roles
│   │   ├── routers/
│   │   │   ├── assets.py             # /api/assets catalog, detail, chart series & market sync
│   │   │   ├── assistant.py          # /api/assistant status, SSE streaming, chat & SQLite history CRUD
│   │   │   ├── market.py             # /api/market/overview gainers, losers, category stats
│   │   │   ├── ml.py                 # /api/ml/risk-clusters, volatility-forecast, volatility-forecast-all
│   │   │   ├── plans.py              # /api/plans rules, SSE stream generation, recalculate & SQLite CRUD
│   │   │   ├── quotes.py             # /api/quotes, SSE /quotes/stream, /watchlist & /providers/*
│   │   │   ├── risk.py               # /api/risk multi-asset LOCF alignment, portfolio & single-asset risk
│   │   │   ├── scenarios.py          # /api/scenarios/compare & curated presets
│   │   │   ├── simulations.py        # /api/simulations create/list/get/delete virtual portfolios
│   │   │   └── time_roi.py           # /api/time-roi activity CRUD & weekly reset
│   │   └── services/
│   │       ├── ai_advisor.py         # OpenRouter client, grounding, guardrails, routing & Offline engine
│   │       ├── chart_data.py         # Multi-range (1D intraday 5m..5Y) OHLC & line series builder
│   │       ├── crypto_ws.py          # Public Coinbase (plus Binance parser) WebSocket client & SSE fanout
│   │       ├── live_quotes.py        # Quote batching cache (30s delayed / 0s WS), FX & freshness labels
│   │       ├── market_data_fetcher.py# 5-year yfinance, AMFI mfapi.in & CoinGecko historical loader
│   │       ├── ml_engine.py          # K-Means risk clustering (k=2..6) & walk-forward Ridge volatility
│   │       ├── plan_engine.py        # Rule-based plan builder, block bootstrap & Remove/Swap/Add
│   │       ├── price_providers.py    # BasePriceProvider contract & ProviderRegistry across 6 classes
│   │       ├── quant_engine.py       # Core NumPy CAGR, Volatility, Sharpe, MDD, VaR, HHI, correlation
│   │       └── time_roi_engine.py    # Time ROI, output/hr, 7-day breakdown & heuristic insight text
│   └── tests/                        # 7 pytest modules (71 collected/passing test cases)
└── frontend/
    ├── index.html                    # Vite HTML entry
    ├── package.json                  # Scripts & React/Recharts/Tailwind/Playwright manifests
    ├── playwright.config.js          # E2E config targeting http://127.0.0.1:8000 (headless Chrome)
    ├── tailwind.config.js / postcss.config.js / vite.config.js
    ├── src/
    │   ├── App.jsx                   # Consent gate, router across 13 paths, LiveQuotesProvider & shell
    │   ├── config/uiExplanations.js  # Plain-English help, Risk Thresholds, thinking timer UX constants
    │   ├── context/LiveQuotesContext.jsx # Single EventSource /api/quotes/stream, 1s batching, watchlist
    │   ├── services/api.js           # Fetch & SSE streaming client wrappers for all backend APIs
    │   ├── utils/formatters.js       # INR/USD formatting, live portfolio mark-to-market helper
    │   ├── components/               # Sidebar, Header, MetricCard, AssetPriceChart, HelpUI, Modals, etc.
    │   └── views/                    # All 12 page views + Consent, Login & embedded About views
    └── tests/
        └── assetra.spec.js           # 26 Playwright E2E tests (25 mocked/standard + 1 opt-in live check)
```

### Verified Tech Stack & Versions
Runtime versions observed on this machine: **Python `3.15.2`**, **Node.js `v26.13.0`**.

| Layer | Technology | Installed Version Verified | Manifest / Declared Constraint |
| :--- | :--- | :--- | :--- |
| **UI Framework** | React & React DOM | `18.3.1` | `^18.2.0` (`frontend/package.json`) |
| **Routing** | React Router (`react-router-dom`) | `7.18.7` | `^7.18.7` |
| **Build Tool** | Vite | `5.4.21` | `^5.1.6` |
| **Styling & Icons** | Tailwind CSS / Lucide React | `3.4.19` / `0.363.0` | `^3.4.1` / `^0.363.0` |
| **Charts** | Recharts | `2.15.4` | `^2.12.3` |
| **API Server** | FastAPI & Uvicorn | `0.162.0` & `0.54.0` | `>=0.110.0` & `>=0.28.0` |
| **Validation** | Pydantic | `2.14.2` | `>=2.6.0` |
| **Quant & Data** | NumPy / Pandas | `2.5.4` / `3.1.0` | `>=1.26.0` / `>=2.2.0` |
| **Machine Learning** | scikit-learn | `1.9.1` | `>=1.5.0` |
| **Database & ORM** | SQLite / SQLAlchemy | `3.53.4` / `2.1.6` | `>=2.0.0` (`sqlalchemy`) |
| **Market & HTTP Clients** | yfinance / httpx / websockets / python-dotenv | `1.8.0` / `0.28.1` / `17.4` / `1.2.4` | `>=1.0.0` / `>=0.27.0` / `>=12.0` / `>=1.0.0` |
| **Testing** | pytest / Playwright (`@playwright/test`) | `9.2.0` / `1.65.2` | `>=8.0.0` / `^1.65.2` |

### System Connection Diagram

```mermaid
flowchart LR
  subgraph Client["Browser (React 18 + Recharts + LiveQuotesContext)"]
    UI["Views & Components"]
    SSEClient["SSE Clients\n(/api/quotes/stream,\n/plans/generate/stream,\n/assistant/stream)"]
  end

  subgraph Backend["FastAPI Backend (backend/app)"]
    Routers["10 REST & SSE Routers"]
    Quant["Quant / Plan / ML / Time ROI Engines"]
    Quotes["LiveQuotes + ProviderRegistry\n(crypto_ws + price_providers)"]
    AI["AI Advisor Service\n(OpenRouter + Offline Fallback)"]
  end

  DB[("SQLite\nbackend/assetra.db\n(10 Tables)")]

  subgraph MarketData["External Market Feeds"]
    CB["Coinbase Public WSS\n(Crypto 24/7, 0s cache)"]
    YF["yfinance + CoinGecko\n(30s cached REST polls)"]
    MF["AMFI mfapi.in\n(Daily NAV)"]
    OPT["Optional Env Feeds\n(Finnhub / Alpaca / TwelveData /\nUpstox / Angel One)"]
  end

  OR["OpenRouter API\nopenrouter.ai/api/v1/chat/completions"]

  UI <-->|"REST JSON + SSE"| Routers
  SSEClient <--> Quotes
  SSEClient <--> AI
  Routers <--> Quant
  Routers <--> DB
  Quant <--> DB
  Quotes <--> DB
  Quotes -->|"Active Real-Time"| CB
  Quotes -->|"Delayed / History"| YF
  Quotes -->|"Daily NAV / History"| MF
  Quotes -.->|"Only if keys in .env"| OPT
  AI -->|"POST stream=true\n(fallback on missing key/error)"| OR
```

---

## 3. Pages

Assetra has **12 sidebar routes** (11 main items in a flat scrollable list plus **Settings** pinned at the bottom) and **1 header-only route (`/login`)**.

| Sidebar Route / Page | What It Shows | What the User Can Do | Backend API Endpoints Called |
| :--- | :--- | :--- | :--- |
| **`/dashboard`** (`DashboardView`) | Portfolio summary banner, Beginner/Detailed mode toggle, "How to read" panel, primary metric cards with status chips & `(i)` tooltips, Backtest vs Today's value comparison, SQLite watchlist strip, historical equity curve vs equal-weight benchmark, category donut chart, and market movers. | Switch **Beginner** (5 core metrics) vs **Detailed** mode (persisted in `localStorage`), switch saved portfolios, star/unstar watchlist symbols, pause/resume quote SSE, navigate to Simulator or Ask AI. | Initial boot: `GET /api/assets`, `GET /api/market/overview`, `GET /api/simulations`; Live SSE: `GET /api/quotes/stream`, `GET /api/watchlist`, `POST /api/watchlist/{symbol}`, `DELETE /api/watchlist/{symbol}` |
| **`/plan`** (`PersonalizedPlanView`) | Indian Rupee input, 3 risk-tier cards (`Low`, `Moderate`, `High`), 1–10Y slider, animated 6-stage thinking progress + skeleton loader, summary strip, donut, risk meter, hypothetical bootstrap outcome range (`p10`/`p50`/`p90`), backtest & worst drawdown, holding cards with roles & `(i)` reasons, saved plans drawer. | Generate plan with real SSE stages, click asset for 5Y chart modal, **Remove**, **Swap**, or **Add** holdings (including Forex manually), view original vs edited comparison, save/load/delete plans in SQLite, **Open in Simulator**. | `POST /api/plans/generate/stream`, `POST /api/plans/recalculate`, `GET /api/plans`, `POST /api/plans`, `DELETE /api/plans/{id}`, `GET /api/assets/{symbol}` |
| **`/assets`** (`ExploreAssetsView`) | Live stream status bar (`ticks/min`, `updated Xs ago`), saved SQLite Watchlist strip, category tabs (`Indian Stocks`, `US Stocks`, `Gold`, `Mutual Funds`, `Forex`, `Cryptocurrencies`), search filter, 18 asset cards with freshness badges & source provider labels. | Search/filter all 18 assets, star/unstar watchlist items, inspect real-time/delayed quote flashes, open `AssetDetailModal` with interactive `1D`/`1W`/`1M`/`6M`/`1Y`/`5Y` Line or Candlestick chart, add asset to Simulator, or Ask AI. | `GET /api/assets/{symbol}`, `GET /api/assets/{symbol}/chart?range=...`, `GET /api/quotes/stream`, `POST/DELETE /api/watchlist/{symbol}` |
| **`/simulator`** (`PortfolioSimulatorView`) | Virtual capital input, `INR`/`USD` base currency toggle, **Weight (%)** or **Amount (₹/\$)** input mode, Auto-Balance to 100%, backtest equity chart vs benchmark, unit allocation table (whole vs fractional + cash residual), saved portfolio list. | Build custom multi-asset allocations, accept handoffs from Explore Assets or Personalized Plan, run NumPy backtest & save to SQLite, load/delete saved portfolios, mark against live prices. | `POST /api/simulations`, `GET /api/simulations`, `DELETE /api/simulations/{id}`, `GET /api/quotes/stream` |
| **`/scenarios`** (`ScenarioComparisonView`) | Side-by-side Portfolio A & Portfolio B editors (capital & weights), curated preset loader, overlaid dual-line performance comparison, metric delta table, educational takeaways. | Edit both portfolios, auto-balance weights, load preset comparisons, run head-to-head comparison, and ask AI about trade-offs. | `GET /api/scenarios/presets`, `POST /api/scenarios/compare` |
| **`/risk`** (`RiskAnalysisView`) | Quantitative risk cards (Volatility, VaR 95%, Sharpe Ratio, HHI & Diversification Score, Max Drawdown) with status chips, Portfolio Selector, Capital Weight vs Risk Contribution bar chart, Pearson Correlation Matrix heatmap. | Switch saved portfolios, inspect concentrated risk drivers vs weights, explore correlation diversification effects, read plain-English explanations & guides. | `POST /api/risk/analyze-portfolio` |
| **`/time-roi`** (`TimeROIView`) | Two sub-tabs (`Time ROI` tracker + hypothetical `SIP Compounding` calculator), Time ROI summary cards with status chips, 5-row (editable) SQLite activity table, category donut, weekly bar/area trend chart, formula & disclaimer. | Create, inline-edit, delete, or reset Time ROI activities persisted in SQLite; run interactive hypothetical SIP calculator (client-side compounding). | `GET /api/time-roi`, `POST /api/time-roi/activities`, `PUT /api/time-roi/activities/{id}`, `DELETE /api/time-roi/activities/{id}`, `POST /api/time-roi/reset` |
| **`/productivity`** (`ProductivityView`) | Weekly output efficiency dashboard synced to the exact same SQLite `time_activities` table: Productive vs Non-Productive split bar chart, 7-day trend chart, Top Productive & Low-Output lists, heuristic AI insight card. | Inspect weekly focus metrics, switch to `/time-roi` to modify activities, or Ask AI about Time ROI. | `GET /api/time-roi` |
| **`/ml-insights`** (`MLInsightsView`) | Educational ML banner, K-Means risk clustering scatter plot (`avg_volatility` vs `avg_return`), silhouette score table (`k=2..6` showing `silhouette_optimal_k=6` vs `chosen_k=3`), 3 cluster summary cards, asset selector, walk-forward Ridge Volatility Forecast chart vs Naive persistence baseline, and full 18-asset MAE/RMSE comparison table. | Switch the inspected asset for individual walk-forward plots, verify which assets beat the naive baseline, and review real data point counts. | `GET /api/ml/risk-clusters`, `GET /api/ml/volatility-forecast?symbol=...`, `GET /api/ml/volatility-forecast-all` |
| **`/assistant`** (`AIAssistantView`) | Hideable saved-conversations left drawer (slide-over drawer on mobile `<768px`), Clear All Chats confirmation, top header provider/model badge (`OpenRouter: ...` or `Offline mode`), streaming token display with Stop button, grounded metric follow-up chips, Copy button, footer runtime status indicator. | Start new chats, load/delete/clear conversations from SQLite, send streamed questions grounded in active portfolio & Time ROI, trigger/abort SSE streaming. | `GET /api/assistant/status`, `GET /api/assistant/conversations`, `POST /api/assistant/conversations`, `GET/DELETE /api/assistant/conversations/{id}`, `DELETE /api/assistant/conversations`, `POST /api/assistant/stream` |
| **`/learning`** (`LearningView` + `AboutView`) | Clickable tutor question chips, 6 asset-class study cards, mathematical formula cards (`CAGR`, `Volatility`, `Sharpe`, `HHI`, `VaR`), plus embedded `AboutView` framework, disclosures & architecture tiles. | Study core quant & asset-class concepts, launch pre-filled questions directly into AI Assistant. | None directly (delegates to AI Assistant route on question click) |
| **`/settings`** (`SettingsView`) | Pluggable Live Price Providers table across all 6 asset classes (`Connected` / `Not configured` / `Fallback` & freshness badges), optional Indian Broker Daily Access Token form (session in backend memory only), **Sync Live Market Data** button, **Review Consent Gate** button, general display preferences (`localStorage`). | Refresh 5Y market histories from public sources, connect/disconnect optional daily Indian broker token, toggle default currency/animations/notifications, revoke consent to re-open the Consent Gate. | `GET /api/providers/status`, `POST /api/assets/refresh-market-data`, `POST /api/providers/broker/connect`, `POST /api/providers/broker/disconnect` |
| **`/login`** (`LoginView`, Header link) | Simple Name & optional Email card noting *"Local educational session — no password or real brokerage auth"*. | Set or clear the local learner profile in `localStorage`. | None (pure `localStorage`) |

---

## 4. Data

### Complete 18-Asset Catalog (Live SQLite Verification)
Right now, `backend/assetra.db` stores **18 assets** and **24,292 `historical_prices` rows**, with **all 18 currently set to `data_source = "real"`**. If public APIs are unreachable or `ASSETRA_OFFLINE_SEED=1` is set during initial seeding, `seed_data.py` falls back to Geometric Brownian Motion synthetic data labeled `data_source = "synthetic"`.

| Symbol | Asset Class | Historical Data Source (`source_provider`) | Live/Quote Source Behavior | Native Currency | Calendar (`trading_days_per_year`) | Unit Rule (`allow_fractional`) | DB History Rows (`historical_prices`) | Current Status in DB |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `RELIANCE` | Indian Stocks | `yfinance (RELIANCE.NS)` | yfinance (Delayed; optional Upstox/Angel broker skeleton) | INR | NSE/BSE (`252`) | Whole (`0`) | 1,236 | `real` |
| `TCS` | Indian Stocks | `yfinance (TCS.NS)` | yfinance (Delayed; optional broker skeleton) | INR | NSE/BSE (`252`) | Whole (`0`) | 1,236 | `real` |
| `INFY` | Indian Stocks | `yfinance (INFY.NS)` | yfinance (Delayed; optional broker skeleton) | INR | NSE/BSE (`252`) | Whole (`0`) | 1,236 | `real` |
| `HDFCBANK` | Indian Stocks | `yfinance (HDFCBANK.NS)` | yfinance (Delayed; optional broker skeleton) | INR | NSE/BSE (`252`) | Whole (`0`) | 1,236 | `real` |
| `AAPL` | US Stocks | `yfinance (AAPL)` | yfinance (Delayed; Finnhub/Alpaca WS if key in `.env`) | USD | NASDAQ/NYSE (`252`) | Fractional (`1`) | 1,254 | `real` |
| `MSFT` | US Stocks | `yfinance (MSFT)` | yfinance (Delayed; Finnhub/Alpaca WS if key in `.env`) | USD | NASDAQ/NYSE (`252`) | Fractional (`1`) | 1,254 | `real` |
| `NVDA` | US Stocks | `yfinance (NVDA)` | yfinance (Delayed; Finnhub/Alpaca WS if key in `.env`) | USD | NASDAQ/NYSE (`252`) | Fractional (`1`) | 1,254 | `real` |
| `GOLD_SGB` | Gold | `yfinance (GC=F × INR=X / 31.1035g)` | yfinance derived formula (Delayed 24×5) | INR | Bullion/COMEX (`252`) | Fractional (`1`) | 1,257 | `real` |
| `GOLD_BEES` | Gold | `yfinance (GOLDBEES.NS)` | yfinance (Delayed; optional broker skeleton) | INR | NSE/BSE (`252`) | Whole (`0`) | 1,235 | `real` |
| `NIFTY50_INDEX` | Mutual Funds | `mfapi.in (AMFI #120716)` | mfapi.in latest NAV (Static daily) | INR | AMFI (`252`) | Fractional (`1`) | 1,238 | `real` |
| `PARAG_PARIKH_FLEXI` | Mutual Funds | `mfapi.in (AMFI #122639)` | mfapi.in latest NAV (Static daily) | INR | AMFI (`252`) | Fractional (`1`) | 1,237 | `real` |
| `HDFC_MIDCAP` | Mutual Funds | `mfapi.in (AMFI #118989)` | mfapi.in latest NAV (Static daily) | INR | AMFI (`252`) | Fractional (`1`) | 1,238 | `real` |
| `USDINR` | Forex | `yfinance (INR=X)` | yfinance (Delayed; Twelve Data WS if key in `.env`) | INR | Forex 24×5 (`260`) | Fractional (`1`) | 1,300 | `real` |
| `EURINR` | Forex | `yfinance (EURINR=X)` | yfinance (Delayed; Twelve Data WS if key in `.env`) | INR | Forex 24×5 (`260`) | Fractional (`1`) | 1,300 | `real` |
| `GBPUSD` | Forex | `yfinance (GBPUSD=X)` | yfinance (Delayed; Twelve Data WS if key in `.env`) | USD | Forex 24×5 (`260`) | Fractional (`1`) | 1,300 | `real` |
| `BTC` | Cryptocurrencies | `yfinance (BTC-USD)` (CoinGecko fallback) | **Coinbase WebSocket** live + CoinGecko/yfinance fallback | USD | Crypto 24/7 (`365`) | Fractional (`1`) | 1,827 | `real` |
| `ETH` | Cryptocurrencies | `yfinance (ETH-USD)` (CoinGecko fallback) | **Coinbase WebSocket** live + CoinGecko/yfinance fallback | USD | Crypto 24/7 (`365`) | Fractional (`1`) | 1,827 | `real` |
| `SOL` | Cryptocurrencies | `yfinance (SOL-USD)` (CoinGecko fallback) | **Coinbase WebSocket** live + CoinGecko/yfinance fallback | USD | Crypto 24/7 (`365`) | Fractional (`1`) | 1,827 | `real` |

### Live vs. Delayed vs. Daily NAV Feeds & Freshness Rules
Implemented across `backend/app/services/crypto_ws.py`, `price_providers.py`, `live_quotes.py`, `backend/app/routers/quotes.py`, and `frontend/src/context/LiveQuotesContext.jsx`:

- **Pluggable Provider Architecture (`BasePriceProvider` & `ProviderRegistry`):**
  - Every provider implements `connect()`, `subscribe(symbols)`, `on_tick(callback)`, and `status()`.
  - **Cryptocurrencies (`BTC`, `ETH`, `SOL`):** Primary public **Coinbase Exchange WebSocket** (`wss://ws-feed.exchange.coinbase.com`, `crypto_ws.py`, also supports Binance JSON payload parsing) starts automatically while SSE clients are subscribed to `/api/quotes/stream`. WebSocket ticks carry **`0s` cache** (`realtime_cache_ttl_seconds = 0`), fan out to SSE queues immediately, and automatically overlay the delayed cache. If WebSocket disconnects, `crypto_ws.py` enters exponential backoff (`5s → max 30s`) and falls back to CoinGecko / yfinance polling.
  - **Delayed REST Assets (Stocks, Gold, Forex):** Polled in batches via `yfinance` (and CoinGecko/yfinance fallback for crypto) using a **30-second cache** (`DEFAULT_CACHE_TTL_SECONDS = 30`, clamped `15–60s`) inside `live_quotes.py` to avoid external rate limits.
  - **Optional Keyed Providers (Disabled by Default):**
    - `FinnhubUSWSProvider` (`US Stocks`): connects to Finnhub or Alpaca WebSocket *only* if `FINNHUB_API_KEY` or `ALPACA_API_KEY`+`ALPACA_SECRET_KEY` exist in `.env`. Otherwise stays `Not configured` and uses delayed `yfinance`. **Real connections: `NOT VERIFIED` (tested via mocks only).**
    - `ForexRealtimeWSProvider` (`Forex`): connects to Twelve Data WS *only* if `TWELVE_DATA_API_KEY` is set. **Real connections: `NOT VERIFIED` (tested via mocks only).**
    - `IndianBrokerProvider` (`Indian Stocks` + `GOLD_BEES`): requires Upstox/Angel One env credentials *and* an active daily token entered via Settings. Note that in code (`price_providers.py` lines `525–539`), `connect()` only marks internal status connected once a token exists — there is no live Upstox/Angel One WebSocket transport loop wired inside `connect()` yet (it serves as a verified credential/token-safe skeleton receiving `record_tick()` calls).
  - **Mutual Funds:** Fetched from `mfapi.in`, always labeled **`NAV updated daily`**, with `animate: false` (never flashes or ticks intraday).
- **SSE Delivery & UI Batching (`LiveQuotesContext.jsx`):**
  - Single `EventSource` to `/api/quotes/stream?symbols=...` auto-pauses when the user clicks Pause or switches tabs (`document.hidden`).
  - Incoming WebSocket bursts are coalesced in the frontend and flushed to React state at **`UI_BATCH_INTERVAL_MS = 1000` (approx. 1 update/second)**.
- **Zero Random/Simulated Ticks & Honest Freshness (`compute_freshness_label` + `computeClientFreshness`):**
  - **`Live`:** Only when `data_source == "real"`, market is currently open (`is_market_open`), source is real-time WebSocket (`is_delayed_source=False`), AND tick age is strictly **`< 5.0` seconds** (`LIVE_FRESHNESS_MAX_AGE_SECONDS = 5.0`; client re-checks every second and ages `Live` → `Delayed` at 5s).
  - **`Market closed`:** Outside trading session (`NSE/BSE` Mon–Fri 09:15–15:30 IST, `NASDAQ/NYSE` Mon–Fri 09:30–16:00 ET, `Forex/COMEX Gold` Sun 17:00 ET–Fri 17:00 ET).
  - **`Delayed`:** Delayed REST poll (`yfinance` / `CoinGecko`), stale WebSocket tick (`>= 5s`), or missing timestamp.
  - **`NAV updated daily`:** All Mutual Funds on real data.
  - **`Demo`:** Fallback when `data_source != "real"`.

---

## 5. The Plan Engine

Implemented in `backend/app/config/plan_rules.py` and `backend/app/services/plan_engine.py`.

### Rule Table (`TARGET_ALLOCATION_RULES`)
Horizon buckets: **`short` (`1–2` years)**, **`medium` (`3–5` years)**, **`long` (`6–10` years)**.

| Risk Level | Horizon Bucket | Gold | Mutual Funds | Indian Stocks | US Stocks | Cryptocurrencies | Total |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Low** | `short` (1–2Y) | 30% | 60% | 10% | 0% | 0% | 100% |
| **Low** | `medium` (3–5Y) | 25% | 55% | 15% | 5% | 0% | 100% |
| **Low** | `long` (6–10Y) | 20% | 55% | 15% | 10% | 0% | 100% |
| **Moderate** | `short` (1–2Y) | 25% | 33% | 22% | 16% | 4% | 100% |
| **Moderate** | `medium` (3–5Y) | 20% | 30% | 25% | 20% | 5% | 100% |
| **Moderate** | `long` (6–10Y) | 15% | 28% | 27% | 25% | 5% | 100% |
| **High** | `short` (1–2Y) | 15% | 22% | 28% | 27% | 8% | 100% |
| **High** | `medium` (3–5Y) | 10% | 20% | 30% | 31% | 9% | 100% |
| **High** | `long` (6–10Y) | 5% | 18% | 32% | 35% | 10% | 100% |

### Constraints, Caps & Small-Budget Rules
- **Input Limits:** `amount_inr >= ₹1,000` (`MIN_AMOUNT_INR`), `years` integer in `1..10`, `risk_level` in `Low | Moderate | High`.
- **Hard Caps:** `SINGLE_ASSET_CAP_PCT = 35.0%` on every holding; `CRYPTO_MAX_PCT_BY_RISK`: **`0%` (Low), `5%` (Moderate), `10%` (High)**.
- **Exclusions:** `Forex` is excluded from auto-generated plans (`EXCLUDED_DEFAULT_CATEGORIES = {"Forex"}`) though permitted via manual Swap/Add. Any asset with `data_source != "real"` or `< 30` real rows is strictly excluded.
- **Small-Amount Affordability Shift:** Because Indian stocks enforce whole shares (`allow_fractional=False`), if `amount_inr × Indian_Stocks_target%` is less than the cheapest Indian stock price, `Indian Stocks` weight shifts to fractional equity `Mutual Funds`.
- **Class Capacity Rebalancing:** If a class target exceeds `(eligible assets in class) × 35%`, the excess shifts to `Mutual Funds` (or `Gold`). Weights are finalized via iterative water-filling (`_assign_capped_weights`) and any rupee rounding diff is reconciled onto the largest holding so allocated rupees sum **exactly** to `amount_inr`.

### Candidate Asset Selection (`_score_candidate`)
Eligible assets are chosen greedily per class in anchor-first order (`Gold` → `Mutual Funds` → `Indian Stocks` → `US Stocks` → `Cryptocurrencies`). Each candidate is scored dynamically against already-selected assets using 5-year Sharpe ratio (`S`), annualized volatility (`σ`), absolute max drawdown (`|MDD|`), average pairwise correlation (`ρ̄`), and K-Means cluster tier bonus (`B`):

- **Low Risk:** `1.6 S - (σ / 8) - (|MDD| / 22) - 1.4 ρ̄ + B` (`+2.0` Lower, `-0.5` Moderate, `-4.0` Higher)
- **Moderate Risk:** `2.0 S - (σ / 16) - (|MDD| / 35) - 1.2 ρ̄ + B` (`+1.4` Lower/Moderate, `-2.0` Higher)
- **High Risk:** `2.2 S - (σ / 45) - (|MDD| / 60) - 1.0 ρ̄ + B` (`+1.5` Moderate/Higher, `+0.2` Lower)

Within multi-slot classes (e.g., ≥ 18% class weight), anchors get higher shares (`1.25 / 1.0 / 0.85`) while keeping every holding ≤ `35%`.

### Reason Text Generation
`_build_plan_payload` constructs deterministic educational reasons inserting exact computed numbers:
> *"You may want to consider `<SYM>` as a `<Role>` (`<Cluster>` ML cluster): `<vol>%` 5Y volatility, `<mdd>%` max drawdown, `<sharpe>` Sharpe ratio, and `<corr>` correlation with the rest of the plan across `<days>` real days (`<provider>`)."*

If a whole-share stock ends up with `units == 0` and leftover cash, an extra explanatory sentence is appended. *(Note: `plan_engine.py` contains `_maybe_rephrase_reason_with_llm` guarded by `use_llm_rephrase=False` by default, which still imports a removed `get_gemini_api_key` function and silently returns the deterministic reason if ever called.)*

### Plan Risk Score & Bootstrap Outcome Range
- **Risk Score (`_compute_risk_score`):**

$$\text{Risk Score} = \text{clamp}\!\left(\text{round}(1.9 \cdot \sigma_{\text{ann}} + 0.45 \cdot |\text{MaxDrawdown}| + 0.5 \cdot w_{\text{crypto}}), \; 5, \; 99\right)$$

- **Hypothetical Outcome Range (`_simulate_outcome_range`):** Seeded (`seed=42`) **block bootstrap** (`block_size=5` days, `n_paths=600` paths, length `years × annualization_days` steps) sampling 5-day blocks of historical daily portfolio returns. Outputs **`p10`** (poor case), **`p50`** (typical case), **`p90`** (good case), and **`chance_of_loss_pct`**, always labeled *"Historical bootstrap outcome range (hypothetical, not guaranteed)"*.

### Remove, Swap, Add & Reweight (`recalculate_personalized_plan`)
- **Remove:** Rejects removing below **3 holdings** (because `3 × 35% = 105% ≥ 100%`; dropping to 2 holdings breaks the `35%` cap). Preserves crypto risk caps when re-normalizing remaining assets via water-filling.
- **Swap:** Replaces `target_symbol` with `replacement_symbol` (capped at `35%`, synthetic assets rejected, Forex allowed), then re-normalizes.
- **Add:** Scales existing holdings proportionally by `(100 - add_weight) / sum(existing)` and inserts `replacement_symbol` (capped at `35%`).

---

## 6. Formulas

Multi-asset portfolio calculations first align all series onto common dates via Last Observation Carried Forward (**LOCF**) and convert USD assets into the portfolio base currency using historical `USDINR` rates in `backend/app/routers/risk.py:get_asset_prices_data`.

### Calendar Scaling Rules (`T_ann`)
- **Individual Asset Analysis (`compute_asset_metrics`):** Uses the asset's own `trading_days_per_year`: **`252`** (Indian Stocks, US Stocks, Gold, Mutual Funds), **`260`** (Forex), **`365`** (Cryptocurrencies).
- **Portfolio Alignment (`get_asset_prices_data`):** Uses **`365`** (including weekends) *only* when all holdings have calendar `365`; **`260`** (weekdays only) *only* when all holdings have calendar `260`; otherwise **`252`** (weekdays only for mixed or stock/gold/MF baskets).

### Implemented Equations & Code Locations

| Metric | Formula Implemented in Code | File & Function | Calendar Scaling (`T_ann`) |
| :--- | :--- | :--- | :--- |
| **Daily Simple Return** | $r_t = \frac{P_t - P_{t-1}}{\max(P_{t-1}, 10^{-8})}$ *(Note: arithmetic, NOT log return)* | `quant_engine.py`: `compute_asset_metrics`, `compute_portfolio_simulation` | N/A |
| **Historical CAGR** | $\text{CAGR}(\%) = \left[\left(\frac{V_{\text{end}}}{\max(V_{\text{start}}, 10^{-8})}\right)^{\frac{1}{\max(N/T_{\text{ann}},\, 0.1)}} - 1\right] \times 100$ | `quant_engine.py`: `compute_asset_metrics`, `compute_portfolio_simulation` | `252`, `260`, or `365` |
| **Annualized Volatility (Single Asset)** | $\sigma_{\text{ann}}(\%) = \text{std}_{\text{sample}}(r,\; \text{ddof}=1) \times \sqrt{T_{\text{ann}}} \times 100$ | `quant_engine.py`: `compute_asset_metrics` | Asset's `252` / `260` / `365` |
| **Annualized Volatility (Portfolio)** | $\sigma_p(\%) = \sqrt{\mathbf{w}^\top \left(\Sigma_{\text{daily}} \cdot T_{\text{ann}}\right) \mathbf{w}} \times 100$ *(where $\Sigma_{\text{daily}} = \text{np.cov}(R, \text{ddof}=1)$)* | `quant_engine.py`: `compute_portfolio_simulation` | Aligned `252` / `260` / `365` |
| **Sharpe Ratio** | $\text{Sharpe} = \frac{(\text{CAGR}/100) - R_f}{\max(\sigma_{\text{ann}}/100,\; 10^{-4})}$, with $R_f = 0.065$ ($6.5\%$) | `quant_engine.py`: `compute_asset_metrics`, `compute_portfolio_simulation` | Inherited from CAGR & $\sigma_{\text{ann}}$ |
| **Maximum Drawdown** | $\text{MDD}(\%) = \min_t \left(\frac{V_t - \max_{s \le t} V_s}{\max(\max_{s \le t} V_s,\, 10^{-8})}\right) \times 100$ | `quant_engine.py`: `compute_asset_metrics`, `compute_portfolio_simulation` | None (path extrema) |
| **1-Day VaR (95%)** | $\text{VaR}_{95\%}(\%) = -\text{Percentile}_{5\%}(r_p) \times 100$ *(single-asset fallback if $\le 5$ returns: $\sigma_{\text{daily}} \cdot 1.645 \cdot 100$)*; rupee amount = $\text{VaR}_{95\%}/100 \times V_0$ | `quant_engine.py`: `compute_asset_metrics`, `compute_portfolio_simulation` | 1-day empirical tail |
| **Herfindahl-Hirschman Index (HHI) & Diversification Score** | $\text{HHI} = \sum_{i=1}^{k} w_i^2$ ($\sum w_i = 1$); $\text{DivScore} = \text{clamp}_{[0,100]}\!\left(\frac{1 - \text{HHI}}{1 - 1/k} \cdot 100\right)$ for $k > 1$ ($0$ if $k=1$) | `quant_engine.py`: `compute_portfolio_simulation` | None |
| **Pearson Correlation** | $\rho_{ij} = \text{corrcoef}(r_i, r_j)$ over aligned asset dates (`np.corrcoef` pairwise & LOCF Nifty alignment) | `quant_engine.py`: `compute_portfolio_simulation`; `ml_engine.py`: `compute_aligned_nifty_correlation` | Aligned dates |
| **Marginal Risk Contribution (%)** | $\text{RC}_i(\%) = \frac{w_i \cdot \left(\Sigma_{\text{ann}}\mathbf{w}\right)_i}{\sigma_p^2} \times 100$ ($\sum_i \text{RC}_i = 100\%$) | `quant_engine.py`: `compute_portfolio_simulation` | Inherited from $\Sigma_{\text{ann}}$ |
| **Units & Leftover Cash** | Fractional: `amt / price`; Whole (`allow_fractional=False` & `amt >= price`): `floor(amt / price)` units + `cash_residual` | `quant_engine.py`: `compute_units_and_residual` | None |
| **Time ROI & Output/Hr** | $\text{Output/hr} = \text{round}(\text{output} / h, 2)$; $\text{Time ROI}(\%) = \frac{\sum_{a:\,\text{output}>0} h_a}{\sum_a h_a} \times 100$ | `time_roi_engine.py`: `compute_output_per_hour`, `compute_time_roi_dashboard` | Weekly log totals |

---

## 7. Machine Learning

Both ML workflows live in `backend/app/services/ml_engine.py` and refuse to train on synthetic series (`data_source != "real"`).

### A. K-Means Asset Risk Clustering (`run_asset_risk_clustering`)
- **4 Input Features (all computed on real 5Y histories):**
  1. `annualized_return` (CAGR % using asset's native calendar)
  2. `annualized_volatility` (% using asset's native calendar)
  3. `max_drawdown` (% peak-to-trough)
  4. `nifty_correlation` (Pearson daily return correlation LOCF-aligned to `NIFTY50_INDEX` dates; `1.0` for `NIFTY50_INDEX` itself)
- **Scaling & Estimator:** `StandardScaler` standardization across all real assets, followed by `KMeans(n_init=20, random_state=42)`.
- **Silhouette Evaluation (`k=2..6`) & `k` Choice (Live Output):**
  - `k=2`: **`0.4614`** | `k=3`: **`0.3977`** | `k=4`: **`0.4313`** | `k=5`: **`0.4568`** | `k=6`: **`0.4789`**
  - Mathematical optimum (`silhouette_optimal_k`): **`6`** (`0.4789`), while the model **hardcodes `chosen_k = 3`** (`0.3977`) so Assetra maps cleanly into 3 UI tiers sorted by ascending cluster average volatility (`Lower risk`, `Moderate risk`, `Higher risk`).

#### Live Cluster Results Observed on `assetra.db`

| Cluster Tier | Assets (`count`) | Avg CAGR | Avg Volatility | Avg Max Drawdown | Avg Nifty Correlation |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Lower risk** (`id=0`) | `RELIANCE`, `TCS`, `INFY`, `HDFCBANK`, `NIFTY50_INDEX`, `PARAG_PARIKH_FLEXI`, `HDFC_MIDCAP` (**7**) | `6.28%` | `19.13%` | `-30.11%` | `0.7182` |
| **Moderate risk** (`id=1`) | `AAPL`, `MSFT`, `NVDA`, `GOLD_SGB`, `GOLD_BEES`, `USDINR`, `EURINR`, `GBPUSD` (**8**) | `13.49%` | `21.79%` | `-29.69%` | `0.0676` |
| **Higher risk** (`id=2`) | `BTC`, `ETH`, `SOL` (**3**) | `-12.38%` | `70.63%` | `-80.01%` | `0.0961` |

### B. Walk-Forward Volatility Forecast (`run_volatility_forecast`, `run_all_assets_volatility_forecast`)
- **Features (6 strictly lagged features at decision index `t`):** `vol_21`, `vol_63`, `vol_126` (annualized 21/63/126-day trailing return std), `ret_21` (21-day trailing price return %), `drawdown_63` (63-day trailing drawdown %), and `vol_ratio` (`vol_21 / vol_63`).
- **Target:** Next 21-period annualized realized volatility over returns `[t : t+21]`.
- **Model & Validation:** `Pipeline([('scaler', StandardScaler()), ('ridge', Ridge(alpha=10.0))])`, predictions clamped at `>= 0.0`. Evaluated chronologically (`shuffle=False`) from `split_pos = max(41, int(0.55 * N_rows))` with `eval_step = 5` whenever test rows `> 300`. For each test row `i`, training uses *only* past rows whose 21-day target horizon completed on or before `cur_ret_idx` (`end_horizons <= cur_ret_idx`).
- **Baseline:** Naive persistence forecast (`predicted next 21d vol = current vol_21`).

#### Live 18-Asset Walk-Forward Results (Executed Against `http://127.0.0.1:8000`)
- **Summary:** **12 of 18** assets beat the naive persistence baseline on MAE (`beat_mae_count = 12`) AND **12 of 18** beat it on **both MAE and RMSE** (`beat_baseline_count = 12`).

| Symbol | Days Avail | Initial Train / Test Pts | Model MAE | Baseline MAE | Model RMSE | Baseline RMSE | Beats Baseline (MAE & RMSE)? |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `RELIANCE` | 1236 | 598 / 99 | 5.25% | 5.62% | 7.36% | 7.84% | **True** |
| `TCS` | 1236 | 598 / 99 | 5.84% | 6.47% | 7.83% | 8.35% | **True** |
| `INFY` | 1236 | 598 / 99 | 6.58% | 6.55% | 8.22% | 8.13% | False |
| `HDFCBANK` | 1236 | 598 / 99 | 5.50% | 5.14% | 7.67% | 7.76% | False |
| `AAPL` | 1254 | 608 / 100 | 8.72% | 10.74% | 13.70% | 15.77% | **True** |
| `MSFT` | 1254 | 608 / 100 | 9.33% | 11.48% | 11.72% | 15.36% | **True** |
| `NVDA` | 1254 | 608 / 100 | 16.39% | 13.82% | 22.12% | 22.63% | False |
| `GOLD_SGB` | 1257 | 610 / 100 | 7.60% | 9.02% | 10.40% | 11.48% | **True** |
| `GOLD_BEES` | 1235 | 598 / 98 | 9.05% | 10.72% | 15.76% | 16.72% | **True** |
| `NIFTY50_INDEX` | 1238 | 600 / 99 | 3.73% | 3.55% | 4.79% | 4.89% | False |
| `PARAG_PARIKH_FLEXI` | 1237 | 599 / 99 | 2.64% | 2.39% | 3.09% | 3.09% | False |
| `HDFC_MIDCAP` | 1238 | 600 / 99 | 4.13% | 4.07% | 5.10% | 5.38% | False |
| `USDINR` | 1300 | 634 / 104 | 1.67% | 2.10% | 2.55% | 2.86% | **True** |
| `EURINR` | 1300 | 634 / 104 | 3.53% | 4.39% | 4.59% | 5.79% | **True** |
| `GBPUSD` | 1300 | 634 / 104 | 1.34% | 1.48% | 1.77% | 1.94% | **True** |
| `BTC` | 1827 | 924 / 152 | 12.65% | 14.44% | 16.12% | 19.12% | **True** |
| `ETH` | 1827 | 924 / 152 | 17.89% | 21.98% | 21.75% | 28.26% | **True** |
| `SOL` | 1827 | 924 / 152 | 22.88% | 23.52% | 27.79% | 30.61% | **True** |

### Honest ML Weaknesses
1. **Overlapping Test Target Windows:** Although the training-cutoff purge (`end_horizons <= cur_ret_idx`) prevents future leakage from the test point into training, test evaluations step every `eval_step = 5` days while predicting a `21`-day window. Adjacent out-of-sample errors therefore overlap by 16 days and are positively autocorrelated, overstating effective independent test degrees of freedom. (Mutual funds and equities share this structure.)
2. **Cluster Metric Mismatch:** `k = 3` (`0.3977`) yields a lower silhouette score than `k = 6` (`0.4789`), grouping high-growth/high-volatility `NVDA` into the same `Moderate risk` cluster as `GOLD_BEES` and `USDINR` mainly due to low correlation with `NIFTY50_INDEX` (`avg_nifty_correlation = 0.0676`).
3. **Hardcoded Hyperparameters & Small Sample for Clustering:** `Ridge(alpha=10.0)` uses a fixed regularization constant with no cross-validation, and K-Means clusters only `n = 18` summary points rather than time-varying portfolio regimes.
4. **Calendar-Dependent `horizon=21` Meaning:** 21 steps equals ~1 calendar month for 252d stocks but 3 weeks for 365d cryptocurrencies.

---

## 8. AI Assistant

Implemented in `backend/app/routers/assistant.py` and `backend/app/services/ai_advisor.py`.

### Configured Provider & Model
- **Configured Provider:** `OpenRouter` (`POST https://openrouter.ai/api/v1/chat/completions`, `stream=true` for SSE), authenticated via `.env` variables `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` (never hard-coded in Python).
- **Active Model Configured Locally (verified via `GET /api/assistant/status`, no key printed):** `meta/muse-ember-1.1:free`.
- **Important Live Observation:** Calling `GET /api/assistant/status` on the live backend reported `effective_mode: "offline"`, `fallback_active: True`, `error_code: "empty"`, `fallback_hint: "OpenRouter stream produced empty text; Offline mode is active."` — demonstrating that the fallback triggered on empty streamed content from that upstream model.

### Request Flow & Grounding Payload
1. Client sends question via `POST /api/assistant/stream` (or `/chat`).
2. `_prepare_turn` validates non-empty input (`<= 1000` chars), enforces **15 requests/minute per client IP** (`RATE_LIMIT_PER_MINUTE = 15`), loads up to **`MAX_HISTORY_MESSAGES = 10`** prior turns, and saves the user message to SQLite (`ai_messages`).
3. `_resolve_grounding_data` loads the active portfolio directly from SQLite via `format_simulation_response` (maintaining Dashboard metric parity), attaches each asset's real DB `description` (with `GOLD_SGB` explicitly normalized to *"Gold 24K (benchmark), derived from COMEX gold futures × USD/INR, not an actual Sovereign Gold Bond"*), loads SQLite Time ROI metrics/activities, and builds `exact_display_strings` inside `build_grounding_context` so numbers are not re-rounded.
4. Advisory/guarantee check (`is_advisory_or_guarantee_request`) intercepts trade-tip requests (*"what should I buy/sell"*, *"guarantee"*, *"double my money"*) immediately before any external LLM call and returns an educational refusal.
5. `SYSTEM_INSTRUCTION` enforces: educational tone only; never recommend buying/selling; always label CAGR as `"historical CAGR (past data)"`; separate general knowledge under `"General background (not from your portfolio)"` with no invented statistics; never say `"Sovereign Gold Bond"`, `"lock-in"`, or `"coupon"` for `GOLD_SGB`; short 3–5 bullet replies ending with `"Want the detailed version?"` unless detailed breakdown requested; and always finish with: `"Assetra provides educational and simulated insights, not guaranteed investment advice."`

### Offline Fallback & Synchronized Status Indicators
- **Fallback Triggers:** Missing `OPENROUTER_API_KEY` or `OPENROUTER_MODEL`, HTTP `401`/`403`/`404`/`429`/`5xx`, `httpx.TimeoutException`, `httpx.RequestError`, JSON error payloads, empty response/stream, or malformed JSON. Any exception or error records sanitized status in `_OPENROUTER_RUNTIME_STATE` (`provider="offline"`, `fallback_active=True`, `error_code=...`) without leaking API keys or raw stack traces.
- **Offline Engine (`generate_intelligent_educational_response`):** Uses strict word-boundary token matching (fixing earlier substring bugs like `eth` in `"whether"`), isolates prior assistant text from overriding explicit current-turn intents, handles legitimate follow-ups, returns a concise clarification for random/unrelated text (*"erfcghb"*, *"asdfgh"*, *"qwerty123"*, weather queries), and renders grounded portfolio/Time ROI/GOLD_SGB/volatility/diversification responses.
- **Status Indicator Parity:** Both the top header badge (`provider-model-badge` / `offline-mode-badge`) and bottom bar (`footer-status-indicator`) read from `/api/assistant/status` (`effective_mode`, `fallback_active`, `provider`, `model`) and update in lockstep from SSE `meta`/`done` events.

### Rate Limit vs. Daily Limit Behavior
- **Assetra Backend Limit:** Enforces a sliding **60-second limit of 15 messages per client IP** (`RATE_LIMIT_PER_MINUTE = 15`), returning HTTP `429` if exceeded. Assetra does **not** implement its own daily counter in SQLite.
- **External Daily Quota (`429`):** OpenRouter's free-tier models carry upstream rate/daily quotas (e.g., upstream HTTP `429`). Whenever OpenRouter returns `429`, `ai_advisor.py` catches it cleanly, switches that turn (and runtime `/status`) to `Offline mode`, and answers via the local engine.

### Test-Mode Mock Header & Restrictions (`x-assetra-mock-ai`)
- Implemented in `backend/app/routers/assistant.py:_resolve_local_mock_ai_mode`:
  - Accepts only `"mock"` (deterministic OpenRouter-style SSE/JSON responses) or `"429"` (simulated rate-limit triggering Offline fallback).
  - **Restricted by Client Host:** Only honored when `request.client.host in {"127.0.0.1", "::1", "localhost", "testclient"}`. Requests arriving from non-loopback hosts ignore the header completely.

---

## 9. Database

SQLite database at `backend/assetra.db` managed by SQLAlchemy ORM (`backend/app/models.py`) across **10 tables**:

| Table Name | Columns | Purpose |
| :--- | :--- | :--- |
| **`assets`** | `id` (PK), `symbol` (unique), `name`, `category`, `current_price`, `currency`, `fx_rate_to_inr`, `price_label`, `unit_label`, `allow_fractional`, `market_calendar`, `trading_days_per_year`, `risk_level`, `description`, `volatility_1y`, `cagr_3y`, `sharpe_ratio`, `max_drawdown`, `change_24h_pct`, `market_cap_or_aum`, `expense_or_pe`, `asset_metadata` (JSON text), `data_source`, `source_provider`, `data_source_label`, `is_simulated` | Stores metadata, latest cached snapshot price, FX rate, 5Y summary metrics, unit rules, and source provenance for all 18 assets. |
| **`historical_prices`** | `id` (PK), `symbol` (FK `assets.symbol`), `date` (`YYYY-MM-DD`), `close_price`, `daily_return`, `data_source` | Stores historical daily closes (`24,292` rows currently) used for backtests, Risk Analysis, Personalized Plans, and ML training. |
| **`virtual_portfolios`** | `id` (PK), `name`, `description`, `initial_amount`, `currency`, `created_at`, `expected_cagr`, `annualized_volatility`, `sharpe_ratio`, `max_drawdown`, `var_95`, `diversification_score`, `risk_category` | Stores simulated/saved virtual portfolios and cached summary metrics. |
| **`portfolio_items`** | `id` (PK), `portfolio_id` (FK `virtual_portfolios.id`), `symbol`, `weight_pct`, `allocated_amount`, `units` | Individual holdings inside a saved virtual portfolio. |
| **`scenario_comparisons`** | `id` (PK), `title`, `portfolio_a_name`, `portfolio_b_name`, `portfolio_a_data` (text), `portfolio_b_data` (text), `comparison_summary`, `created_at` | ORM table schema for saved scenario comparisons (created in schema; UI primarily calls stateless `/api/scenarios/compare`). |
| **`time_activities`** | `id` (PK), `name`, `hours`, `output_count`, `output_unit`, `is_productive`, `color`, `created_at` | Stores weekly tracked activities powering both **Time ROI** and **Productivity** pages (plus AI grounding). |
| **`ai_conversations`** | `id` (PK), `title`, `created_at`, `updated_at` | Top-level saved chat sessions shown in AI Assistant chat history. |
| **`ai_messages`** | `id` (PK), `conversation_id` (FK `ai_conversations.id`), `role`, `content`, `mode`, `concepts_json`, `followups_json`, `created_at` | Ordered turns within each AI conversation (persists whether each turn came from `openrouter` or `offline`). |
| **`watchlist_items`** | `id` (PK), `symbol` (unique), `created_at` | Persistent user watchlist displayed on Dashboard and Explore Assets. |
| **`saved_plans`** | `id` (PK), `name`, `amount_inr`, `risk_level`, `years`, `original_plan_json`, `edited_plan_json`, `created_at`, `updated_at` | Stores generated and user-edited Personalized Plans for reload and side-by-side original vs edited comparison. |

---

## 10. Tests

Both full test suites were executed directly in this session against the current repository state.

### Test Execution Results

| Suite | Command | Passed | Failed | Skipped | Duration / Notes |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Backend `pytest`** | `python -m pytest -v` (in `backend/`) | **71** | **0** | **0** | `62.19s` (`815` deprecation warnings from FastAPI `on_event`, SQLAlchemy `declarative_base`/`utcnow`, Pydantic `config`, and Python `3.15` `utcfromtimestamp`) |
| **Frontend Playwright** | `npx.cmd playwright test --reporter=list` (in `frontend/`) | **25** | **0** | **1** | `2.2m` (Test #26 `AI Assistant live check` skipped because `LIVE_AI_CHECK=1` is unset) |

### Plain-English Summary of Backend Test Groups (`71` Cases across `7` Files)
- `test_ai_chatbot.py` (**23 cases**, including `@pytest.mark.parametrize` for 4xx/5xx/network failures): Verifies missing-key offline fallback, SQLite multi-turn history & Clear All, mocked OpenRouter grounding/history caps, graceful fallback on 401/403/404/429/500/timeout/empty/malformed responses and runtime `/status` recovery, buy/sell/guarantee refusal, 1000-char & 15/min rate limits, SSE streaming, Dashboard metric parity, exact `GOLD_SGB` / historical CAGR wording, local `x-assetra-mock-ai` guard, word-boundary intent routing, history isolation, and clarification for nonsense inputs.
- `test_live_quotes.py` (**12 cases**): Verifies freshness labels (`Live < 5s`, `Delayed`, `Market closed`, `NAV updated daily`, `Demo`), 24×7 / 24×5 / NSE / NYSE market calendars, 30s cache TTL, USD/INR + `GOLD_SGB` conversion, crypto CoinGecko/yfinance fallback, watchlist SQLite CRUD & SSE disconnect cleanup, `1D` 5m intraday & OHLC chart ranges, mocked WebSocket 0s-cache tick ingestion & reconnect fallback, pluggable providers when keys missing/present, and broker daily token redaction.
- `test_quant_correctness.py` (**10 cases**): Hand-verified mathematical checks for whole vs fractional units/cash residuals, P&L, constant volatility & 252/260/365 calendar scaling, max drawdown, single-asset portfolio identity, HHI concentration, Euler risk contributions summing to 100%, diagonal self-correlation `1.0`, FX doubling invariance, and non-100% weight rejection.
- `test_assetra.py` (**10 cases**): End-to-end API coverage across all 6 asset classes individually, mixed multi-asset portfolios, simulation save/load, risk analysis, scenario comparison, synthetic fallback, USD base currency, `GOLD_SGB` notes, and CoinGecko fallback.
- `test_personalized_plan.py` (**7 cases**): Validates rule inputs, 100% allocation & exact rupee totals, 35% asset cap, crypto tier caps (`0%`/`5%`/`10%`), horizon equity monotonicity, whole-share small-budget shifts to Mutual Funds, reason accuracy, remove/swap/add recalculation, SQLite plan CRUD, and synthetic asset exclusion.
- `test_ml.py` (**5 cases**): Validates K-Means feature extraction, exclusion of synthetic series, volatility-sorted cluster labels, non-leaky chronological walk-forward split & baseline comparison, live DB ML endpoints, and 5Y data + 18-asset summary parity.
- `test_time_roi.py` (**4 cases**): Hand-checked output/hour math, seed data Time ROI % (`44.4%` — `16h / 36h`), 100% share normalization on custom inputs, and SQLite activity CRUD recalculation.

### Plain-English Summary of Playwright E2E Tests (`26` Tests in `frontend/tests/assetra.spec.js`)
- **Tests 1, 2, 7:** Consent gate, `#07110D`/`#10B981`/`#7C3AED` theme, optional login, flat hover/pin/keyboard desktop sidebar (`~64px` collapsed, overlay open without pushing content, 300ms close, localStorage pin persistence, bottom Settings at 1280×720), and `390×844` mobile drawer navigation.
- **Tests 3, 4, 8, 9, 11:** All 6 asset classes in Explore Assets + Gold 24K benchmark label; Portfolio Simulator amount-mode simulation/save/USD toggle; Risk Analysis heatmap & contributions; Scenario Comparison edits/results; Settings Sync & Consent Gate reset.
- **Tests 5, 6:** Time ROI cards, activity table, donut, SQLite CRUD & SIP tab; shared Productivity page charts & purple insight card.
- **Tests 10, 12, 22, 23, 24, 25 (+ skipped 26):** AI Assistant with `x-assetra-mock-ai: mock` testing streaming, Stop button, trade-tip refusal, provider/model & Offline status consistency, hideable history panel width + reload + Clear All + mobile drawer, Dashboard metric parity + `GOLD_SGB` / CAGR accuracy, and `x-assetra-mock-ai: 429` smooth Offline fallback. Test 26 (`LIVE_AI_CHECK=1`) is skipped by default.
- **Tests 13, 18:** ML Insights K-Means scatter, silhouette `k=2..6` & Ridge forecast table; Beginner/Detailed Dashboard toggle, status chips, `(i)` tooltips, and How-to-read guides.
- **Tests 14, 15, 17, 19, 20:** Watchlist SQLite persistence, Pause/Resume, tick green/red flashing, Mutual Fund non-animation, Reconnecting state, chart `1D..5Y` & Candlestick toggle, ~1s UI batching, `ticks/min`, `updated Xs ago`, 5s `Live`→`Delayed` aging, moving `1D` window, and Settings provider statuses / Connect Broker validation.
- **Tests 16, 21:** Personalized Plan inline validation, streaming thinking stages, ₹20,000 Moderate 3Y math (`100%` weights / `₹20,000` sum), asset modal, remove, swap, comparison, SQLite save/reload, Simulator handoff, and `390×844` mobile zero-horizontal-scroll check.

### What These Tests Do NOT Prove
- **Real OpenRouter Quality / Availability:** All automated Playwright UI tests (Tests 1–25) mock `/api/assistant/**` via `x-assetra-mock-ai`, and `pytest` mocks HTTP calls via `monkeypatch`. Real OpenRouter responses are **`NOT TESTED`** by default (Test 26 is skipped unless `LIVE_AI_CHECK=1` is passed, and live `/api/assistant/status` showed the currently configured free model returned empty stream text).
- **Optional Paid Real-Time Feeds:** Live WebSocket connections for Finnhub, Alpaca, Twelve Data, Upstox, and Angel One are **`NOT VERIFIED`** against real external servers (unconfigured keys; tested strictly via mocks/unit tests).
- **Continuous Public Exchange Streaming:** Coinbase WS behavior in automated tests relies on mocked WebSocket connections and intercepted SSE frames rather than sustained 24h external socket uptime.
- **Scale, Multi-User Auth, and Non-Chrome Browsers:** Playwright runs solely on headless Chrome at single-user local scale; Firefox/Safari compatibility, concurrent multi-user SQLite lock contention, and production security hardening are untested.

---

## 11. Setup (Windows)

### Prerequisites
- **Python 3.10+** (verified on `3.15.2`)
- **Node.js 18+** (verified on `v26.13.0`; in Windows PowerShell use `npm.cmd` and `npx.cmd` if `.ps1` script execution is restricted)

### Environment Variable Names Only (`backend/.env.example`)
Copy `backend/.env.example` to `backend/.env` and populate only what you need (leave optional keys blank to run safely in Offline/Delayed mode; **never** commit `.env`):

- `OPENROUTER_API_KEY` — Optional OpenRouter bearer key for live AI tutor
- `OPENROUTER_MODEL` — Optional OpenRouter model slug (e.g., an OpenRouter free/paid model ID; must be non-empty alongside key)
- `FINNHUB_API_KEY` — Optional US Stocks WebSocket key
- `ALPACA_API_KEY` — Optional US Stocks WebSocket key (pair with secret)
- `ALPACA_SECRET_KEY` — Optional US Stocks WebSocket secret
- `UPSTOX_API_KEY` — Optional Indian Stocks/Gold ETF broker credential
- `UPSTOX_API_SECRET` — Optional Indian Stocks/Gold ETF broker secret
- `UPSTOX_ACCESS_TOKEN` — Optional pre-populated daily broker token (or connect in Settings UI)
- `ANGEL_API_KEY` — Optional Angel One SmartAPI credential
- `ANGEL_CLIENT_CODE` — Optional Angel One client code
- `TWELVE_DATA_API_KEY` — Optional Forex real-time WebSocket key

### Exact Install, Build & Run Steps (Windows)

```powershell
# 1. Install backend Python dependencies
cd C:\Users\Haiyan\.gemini\antigravity\scratch\assetra\backend
python -m pip install -r requirements.txt

# 2. Install frontend dependencies & build static bundle (served by FastAPI)
cd ..\frontend
npm.cmd install
npm.cmd run build

# 3. Start Assetra (either start_assetra.bat from repo root OR uvicorn directly)
cd ..\backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open **`http://127.0.0.1:8000`** in the browser (Swagger docs at **`http://127.0.0.1:8000/docs`**). Alternatively, double-click `start_assetra.bat` at the project root. For Vite HMR development, also run `npm.cmd run dev` in `frontend/` (`http://localhost:3000` proxies `/api` to `:8000`).

### Exact Test Commands

```powershell
# Backend full test suite (run with uvicorn stopped or SQLite idle cleanly)
cd C:\Users\Haiyan\.gemini\antigravity\scratch\assetra\backend
python -m pytest -v

# Frontend full Playwright E2E suite (requires backend running on http://127.0.0.1:8000)
cd C:\Users\Haiyan\.gemini\antigravity\scratch\assetra\frontend
npx.cmd playwright test --reporter=list

# Optional: include Test #26 real OpenRouter smoke test (uses live OpenRouter quota)
$env:LIVE_AI_CHECK = "1"
npx.cmd playwright test --reporter=list
```

---

## 12. Security and Safety

### Secret Storage & Hygiene
- `.env` files are read strictly inside backend services (`ai_advisor.py`, `price_providers.py`) via `os.getenv` / `python-dotenv`. No `.env` value is exposed in frontend bundles, API responses, or logs.
- Optional daily Indian broker tokens submitted from **Settings** (`POST /api/providers/broker/connect`) are kept solely in backend process memory (`_daily_token` in `IndianBrokerProvider`), redacted from logs, and never returned in `GET /api/providers/status`.
- `.gitignore` excludes `.env`, `*.db`, `*.log`, `node_modules/`, `frontend/dist/`, `frontend/test-results/`, `frontend/test-screenshots/`, `__pycache__/`, `*.pyc`, `*.pyo`, and `.pytest_cache/`.

### Git History Secret Audit
- Checked `git log --all --full-history -- ".env" "backend/.env" "frontend/.env"`: **no `.env` file has ever been committed to git history.**
- Checked commits touching **`backend/.env.example`** (`9898788`, `6814b73`, `a0f9fa9`, `72e6ce9`, `0effdc1`):
  - **`9898788`**: Created empty `GEMINI_API_KEY=`.
  - **`6814b73`**: **SECURITY FINDING — accidentally committed a non-empty `GEMINI_API_KEY` value inside `backend/.env.example`** *(value omitted here)*.
  - **`a0f9fa9`**: Removed the accidental value and restored empty `GEMINI_API_KEY=`.
  - **`72e6ce9` & `0effdc1`**: Expanded empty placeholders and replaced `GEMINI_API_KEY` with empty `OPENROUTER_API_KEY=` and `OPENROUTER_MODEL=`.
  - **Action Recommendation:** Because commit `6814b73` remains reachable in git history, that Google AI Studio key should be treated as exposed and revoked/rotated if not already done, or scrubbed via `git filter-repo` if the repository is public.

### Every Disclaimer Shown in the App
1. **Advisory Consent Gate (`AdvisoryConsentView.jsx`):** Full blocking modal stating Assetra is a virtual analytics/learning sandbox — not a brokerage, wallet, or SEBI/SEC-registered investment advisor — with zero guaranteed returns and transparent data-source disclosures.
2. **Global Top Banner (`EducationalBanner.jsx`):** Dismissible header strip: *"Educational Simulation Platform: Assetra does not handle real money, execute live trades, or guarantee returns. Historical analytics and AI explanations are strictly for learning."*
3. **Personalized Plan (`plan_rules.py` / `PersonalizedPlanView.jsx`):** *"Educational illustration only. Assetra is not a SEBI-registered investment adviser and this is not personalised investment advice."* + outcome label *"Historical bootstrap outcome range (hypothetical, not guaranteed)"*.
4. **Live Quotes & Asset Modals (`live_quotes.py` / `AssetDetailModal.jsx` / `DashboardView.jsx`):** *"Prices may be delayed. For education only."* and `"Hypothetical simulation"` badge on Today's Value.
5. **AI Assistant (`ai_advisor.py` / `AIAssistantView.jsx`):** Mandatory closing sentence appended on every reply: *"Assetra provides educational and simulated insights, not guaranteed investment advice."*
6. **Time ROI (`time_roi_engine.py` / `TimeROIView.jsx`):** *"Time ROI is a simplified productivity metric and does not represent financial return."* + SIP tab note *"Educational math illustration only. Markets fluctuate and returns are never guaranteed."*
7. **ML Insights (`ml_engine.py` / `MLInsightsView.jsx`):** *"Educational ML models trained on historical data. Not predictions you can rely on and not financial advice."*
8. **Scenario Comparison (`scenarios.py`):** *"Educational Caveat: Historical simulations never guarantee future returns."*
9. **About / Financial Learning (`AboutView.jsx`):** Dedicated yellow safety block listing No Real Money, No Trade Execution, No Financial Advice (SEBI/SEC/FCA), and Past Performance Caveat.

---

## 13. Limitations and Known Issues

1. **Client-Side-Only Login (`LoginView.jsx`):** Stores display name/email purely in `localStorage`. There is no user authentication, password, JWT session, or multi-tenant isolation.
2. **Single-User Local Persistence & Open CORS:** `backend/app/main.py` configures `allow_origins=["*"]` with `allow_credentials=True`, and all saved portfolios, plans, chats, watchlist items, and Time ROI activities live in one unauthenticated local SQLite database (`assetra.db`). Not ready for public multi-user hosting.
3. **Hardcoded Market Sentiment (`market.py`):** `GET /api/market/overview` returns hardcoded `"market_sentiment_index": 62` and `"market_sentiment_label": "Constructive Multi-Asset Risk Appetite"` rather than a computed indicator.
4. **OpenRouter Free-Tier Limits & Empty Stream Behavior:** Free OpenRouter models impose upstream rate/daily quotas (HTTP `429`), and the currently configured model (`meta/muse-ember-1.1:free`) was observed returning empty stream output during runtime checks (`error_code: "empty"`), causing automatic fallback to Offline mode.
5. **Indian Broker Feed Is a Skeleton (`price_providers.py`):** `IndianBrokerProvider` validates `.env` credentials and an in-memory daily token in Settings, but its `connect()` method does not open an actual Upstox or Angel One WebSocket connection (`record_tick` must be invoked externally/in tests).
6. **External Free-API Fragility:** `yfinance`, `CoinGecko`, and `mfapi.in` can throttle, lag, or fail transiently without paid SLAs; `mfapi.in` updates NAVs once daily.
7. **Dead Gemini Reference in Plan Rephrasing & Requirements:** `plan_engine.py:_maybe_rephrase_reason_with_llm` (disabled by default) still imports removed `ai_advisor.get_gemini_api_key` and `google.genai` `gemini-2.5-flash` (silently swallowed in `except Exception`), and `backend/requirements.txt` still pins `google-genai>=0.1.0`.
8. **ML Validation Overlap:** Walk-forward volatility tests evaluate every 5 trading days over a 21-day target horizon, leaving overlapping test windows; K-Means fixes `k=3` despite `k=6` scoring higher on silhouette.
9. **Framework Deprecation Warnings:** `pytest` emits 815 deprecation warnings (`@app.on_event("startup")`, `declarative_base()`, Pydantic class `Config`, `datetime.utcnow()`, `datetime.utcfromtimestamp()` in Python 3.15).

---

## 14. Git History

### Branches & Current Location
- **`main` (HEAD `6672b63`):** Holds all **latest work** (including sidebar refinement, OpenRouter hardening, intent-routing fixes, Personalized Plan redesign, and tests).
- **`origin/main` & `feature/multi-asset-and-layout` (`72e6ce9`):** Behind local `main` by commits `092f2e1` through `6672b63` (latest commits have **not** been pushed to `origin/main` yet).
- **`master` (`9898788`):** Baseline checkpoint before Phases 2–4.

### Milestone Commit Timeline (`master` → `main`)

| Commit | Summary |
| :--- | :--- |
| `9898788` | Baseline Assetra checkpoint before Phase 2–4 (`master`) |
| `baee0f8` | Unified multi-asset engine, real market data, router & responsive sidebar |
| `8d284ce` | Added quant correctness tests & fixed risk weight validation |
| `c14e43f` | Gold 24K benchmark note, Time ROI, Productivity, Consent Gate, Login, Dark Green/Emerald/Purple theme |
| `3f0f542` | Rebuilt Time ROI & Productivity pages with SQLite CRUD APIs & Playwright coverage |
| `84f2e65` | Expanded Playwright E2E coverage & fixed silent refresh |
| `92349cc` | Upgraded AI Assistant with SQLite history, SSE streaming, grounding, guardrails & limits |
| `a0f9fa9` | Added scikit-learn ML Insights (K-Means + walk-forward Ridge forecast) & cleaned `.env.example` |
| `a5dec27` | Upgraded ML Insights with 5Y histories & 18-asset forecast summary table |
| `72e6ce9` | Added Personalized Plan, pluggable live quotes/SSE charts & E2E tests (`origin/main` HEAD) |
| `092f2e1`–`ea0f00c` | Grouped sidebar phase, OpenRouter switch (`0effdc1`), hideable chat history (`15caeb8`), exact Dashboard grounding & concise AI answers (`ea0f00c`) |
| `b9301c4` | Added default Playwright AI mocking (`x-assetra-mock-ai`), 429 fallback test & `LIVE_AI_CHECK=1` gate |
| `8472949`–`92060c0` | Fixed word-boundary intent routing, history isolation, clarification replies, unified AI status indicators & OpenRouter error handling |
| `b4d4494` → `6672b63` | Restored hover-overlay sidebar with pin support, bottom-pinned Settings & flat navigation list (**current `main` HEAD**) |

---

## 15. Presentation Help

### 5-Minute Live Demo Script (Ordered by Sidebar Navigation)
1. **0:00–0:35 — Advisory Consent Gate & Dashboard (`/dashboard`):** Launch clean incognito tab to show the mandatory Consent Gate before entry. Accept all 3 disclosures and land on **Balanced Starter Portfolio**. Toggle **Beginner** vs **Detailed**, point out plain-English subtitles, **Good / Okay / Watch out** chips, and **Backtest vs Today's value** comparison.
2. **0:35–1:30 — Personalized Plan (`/plan`):** Enter **₹20,000**, select **Moderate** risk and **3 years**, and click Generate. Highlight the streamed 6-stage thinking progress, summary strip, donut allocation, risk meter, hypothetical `p10/p50/p90` bootstrap outcomes, and deterministic metric-backed reasons. Demonstrate clicking a holding for its chart modal, **Remove/Swap**, and **Open in Simulator**.
3. **1:30–2:10 — Explore Assets (`/assets`) & Live Mechanics:** Filter across the 6 classes, star/unstar a Watchlist asset, point out honest freshness badges (`Live < 5s` vs `Delayed` vs `NAV updated daily` for Mutual Funds), open an asset modal, and toggle `1D` intraday & Line/Candlestick view.
4. **2:10–2:55 — Portfolio Simulator (`/simulator`), Scenario Comparison (`/scenarios`) & Risk Analysis (`/risk`):** Show whole-share vs fractional unit rounding and residual cash, run a head-to-head A vs B comparison, then open Risk Analysis to contrast **Capital Weight vs Risk Contribution %** (e.g., `BTC` risk contribution exceeding its capital weight) and green inverse/low-correlation Gold cells in the Pearson heatmap.
5. **2:55–3:35 — Time ROI (`/time-roi`) & Productivity (`/productivity`):** Add or edit a tracked activity row in SQLite, show instant recalculation (`productive_hours / total_hours`), and show the synchronized Productivity view.
6. **3:35–4:15 — ML Insights (`/ml-insights`):** Show K-Means clusters (`Lower / Moderate / Higher risk`), openly mention why `chosen_k=3` vs `silhouette_optimal_k=6`, and show the 18-asset walk-forward Ridge Volatility table (**12/18** beating naive persistence).
7. **4:15–5:00 — AI Assistant (`/assistant`), Learning (`/learning`) & Settings (`/settings`):** Ask *"Why is my portfolio risky?"* and *"What is GOLD_SGB?"* (pointing out exact Dashboard metric parity, `"historical CAGR (past data)"`, and non-advisory disclaimer + Offline fallback badge if OpenRouter is unavailable), then conclude in **Settings** showing the 6-class Provider Status table (`Coinbase WebSocket` vs `Delayed` vs `AMFI Daily NAV`).

### 15 Likely Evaluator Questions & Honest Code-Backed Answers
1. **Q: Are your numbers invented by the LLM or computed deterministically?**
   A: Computed deterministically in Python (`NumPy`, `Pandas`, `scikit-learn`) inside `quant_engine.py`, `ml_engine.py`, and `plan_engine.py`. The AI Assistant receives pre-computed JSON + `exact_display_strings` from SQLite/simulation so it cannot invent prices or metrics.
2. **Q: Why use `yfinance` / `mfapi.in` instead of paid brokerage feeds?**
   A: Zero-cost reproducibility for an academic sandbox. The codebase already abstracts feeds behind `BasePriceProvider` so Finnhub, Alpaca, Twelve Data, or Upstox/Angel One can plug in via `.env` without changing frontend views.
3. **Q: Is `GOLD_SGB` a real NSE Sovereign Gold Bond price?**
   A: No. It is a **24K Gold per-gram INR benchmark** computed as `(GC=F COMEX Gold × INR=X) / 31.1034768`, clearly labeled everywhere so learners do not confuse it with RBI bond coupons or lock-in rules.
4. **Q: How do you align 24/7 crypto (`365d`), 24×5 forex (`260d`), and equity (`252d`) prices without lookahead bias?**
   A: `get_asset_prices_data` in `risk.py` applies Last Observation Carried Forward (LOCF) onto common calendar dates and switches annualization scaling (`252`, `260`, or `365`) deterministically by holding mix.
5. **Q: Why does Portfolio Simulator leave "Leftover Cash" on Indian stocks?**
   A: `allow_fractional=False` on Indian stocks & `GOLD_BEES`, mirroring real whole-share equity purchasing (`floor(allocated / price)`). US stocks, crypto, `GOLD_SGB`, and mutual funds allow fractional units.
6. **Q: How do you ensure the Personalized Plan stays compliant with educational non-advisory rules?**
   A: Rules live transparently in `plan_rules.py` (capped `35%` single asset, crypto `0%/5%/10%`), Forex excluded by default, every view displays non-advisory disclaimers, and reasons use `"You may want to consider"` instead of buy/sell commands.
7. **Q: Why does K-Means use `k=3` when `k=6` has a higher silhouette score (`0.4789` vs `0.3977`)?**
   A: `chosen_k=3` is hardcoded in `ml_engine.py` to yield three interpretable UI tiers (`Lower`, `Moderate`, `Higher`), while the UI openly displays all `k=2..6` silhouette scores so evaluators can inspect the trade-off.
8. **Q: Does your walk-forward volatility forecast leak future returns?**
   A: Training never leaks future labels: `np.searchsorted(end_horizons, cur_ret_idx)` ensures every training sample's 21-day target window ended before the test prediction date. However, because `eval_step=5` steps through a 21-day target window, adjacent *test* observations overlap by 16 days.
9. **Q: Why did Ridge beat naive persistence on 12 of 18 assets, and lose on 6 (like `INFY`, `NVDA`, Mutual Funds)?**
   A: Volatility clusters tightly (`vol_21` is already a strong baseline), and linear Ridge with fixed `alpha=10.0` tends to beat naive persistence where trailing 63d/126d mean reversion helps (e.g., Crypto, US large caps, Forex), whereas sudden regime jumps (`NVDA`) or ultra-smooth NAVs (`Mutual Funds`) favor persistence.
10. **Q: How do you prevent real-time price animations from turning into fake random jitter?**
    A: Zero `Math.random()` ticks exist. `LivePriceValue` animates solely on real SSE payload transitions arriving from backend WebSockets/polls, skips Mutual Funds (`animate=False`), and client freshness decays `Live` → `Delayed` automatically after `5.0s`.
11. **Q: What happens when OpenRouter hits its daily quota, times out, or returns an invalid response?**
    A: `ai_advisor.py` catches HTTP 4xx/5xx, timeouts, network errors, malformed JSON, and empty streams (actually observed in live status with the configured free model), switches `_OPENROUTER_RUNTIME_STATE` to `Offline mode`, and answers via the local deterministic engine without crashing.
12. **Q: How did you stop the offline chatbot from misrouting words like "whether" or "method" to cryptocurrency?**
    A: Replaced substring checks with regex word-boundary token matching, stopped assistant turns from poisoning history topic detection, gave the current question top priority, and added strict unclear/nonsense detection returning a clarification prompt.
13. **Q: How is the test suite kept reliable without burning OpenRouter's free 50-request/day limit?**
    A: Playwright intercepts `/api/assistant/**` on loopback with `x-assetra-mock-ai: mock` (or `429` for fallback testing), while Test 26 (`LIVE_AI_CHECK=1`) isolates real OpenRouter verification on demand. `assistant.py` rejects that header from non-local hosts.
14. **Q: Is user authentication production-ready?**
    A: No. Consent and Sign-In use client-side `localStorage` only, with a single local SQLite DB. Multi-user deployment would require server-side auth, scoped user tables, and restricted CORS.
15. **Q: Is **Time ROI** financially coupled to returns?**
    A: No. It is a parallel habit/productivity ratio (`productive_hours / total_hours × 100`) intentionally disclaimed as *not representing financial return*.

### Technical Glossary (Plain Words)
- **AMFI NAV:** End-of-day per-unit price ("Net Asset Value") of an Indian mutual fund, published once daily after markets close.
- **Annualized Volatility ($\sigma$):** How wide an asset's day-to-day percentage swings typically stretch when scaled up to a full year (`252`, `260`, or `365` days).
- **Backtest:** Testing how an allocation *would* have behaved using real past prices from `historical_prices`. Past backtests never guarantee future results.
- **Block Bootstrap (`Outcome Range`):** Re-sampling 5-day historical chunks thousands/hundreds of times (`600` paths here) to estimate hypothetical poor (`p10`), middle (`p50`), and strong (`p90`) future ranges.
- **CAGR (Compound Annual Growth Rate):** Steady equivalent yearly growth rate connecting starting value to ending value over past data.
- **Correlation (Pearson):** A `-1` to `+1` score showing whether two assets move together (`+1`), independently (`0`), or in opposite directions (`-1`, helpful for cushioning drops).
- **Diversification Score & HHI:** HHI (`0` to `1`) measures whether money is packed into one asset (`1.0`); Assetra flips HHI into a `0–100` Diversification Score where higher means better spread.
- **Leftover Cash (`Cash Residual`):** Unspent rupees left over when buying whole Indian shares (`allow_fractional=False`) that cannot divide into partial units.
- **LOCF (Last Observation Carried Forward):** Filling weekend or market-holiday gaps with the most recent known price so assets on different calendars align cleanly on shared dates.
- **Max Drawdown:** The steepest percentage drop from a historical peak to a subsequent trough before recovering.
- **Naive Persistence Baseline:** A simple benchmark forecast assuming next month's volatility equals this month's volatility (`next 21d vol = last 21d vol`).
- **Ridge Regression:** Linear regression with an L2 penalty (`alpha=10.0`) that shrinks weights to curb overfitting on correlated volatility features.
- **Risk Contribution (%):** How much of the portfolio's total risk (volatility) comes from each holding—small volatile assets like crypto can drive disproportionate risk.
- **Sharpe Ratio:** Past excess return above a `6.5%` baseline divided by annualized volatility (reward earned per unit of risk).
- **Silhouette Score (`-1` to `+1`):** Measures how tightly grouped K-Means clusters sit compared to neighboring clusters.
- **SSE (Server-Sent Events) & WebSocket:** Persistent streaming channels pushing real-time crypto ticks (`WebSocket` → `SSE`) and streamed AI/plan steps directly to the browser without polling every second.
- **Time ROI:** Percentage of tracked weekly hours spent on activities with measurable outputs (`productive_hours / total_hours × 100`).
- **Value at Risk (VaR 95%, 1-Day):** Threshold loss you would expect *not* to exceed on 95 out of 100 historical days.
- **Walk-Forward Validation:** Testing a forecasting model strictly chronologically forward in time, training only on past completed windows before predicting future ones.

---

## Claims Check Table

Audit of statements in the UI (`frontend/src/`), backend, and `README.md` that overstate, contradict current code, or remain unverified:

| Source / Location | Actual Statement / Claim | Code & Data Reality | Verdict |
| :--- | :--- | :--- | :--- |
| `README.md:14` | *"All historical price series and market statistics are simulated educational datasets."* | Currently **all 18 assets** in SQLite hold **`real`** historical series from `yfinance` and `mfapi.in`; synthetic GBM is only an offline fallback. | **Outdated / Inaccurate** |
| `README.md:26, 36, 47, 92` | *"252-day historical prices"*, *"15 assets + 3,780 price records"*, *"5 major asset classes"* | App now tracks **18 assets across 6 asset classes** with **~5 years** of history (**24,292** price records total) and calendars `252`, `260`, and `365`. | **Outdated** |
| `README.md:43` | *"Gold & Bullion: Sovereign Gold Bond (SGB) Benchmark"* | `GOLD_SGB` is **not** a Sovereign Gold Bond; it was renamed to **`Gold 24K (Benchmark)`**, derived from `GC=F × INR=X / 31.1035g`. | **Outdated / Corrected in App** |
| `README.md:51` | *"Standard deviation of daily log returns scaled by √252"* | `quant_engine.py` uses **simple arithmetic percentage returns** `(P[t] - P[t-1]) / P[t-1]`, not log returns, and scales by `252`, `260`, or `365`. | **Inaccurate** |
| `README.md:27, 170–187` | *"Gemini API" / "Google Gemini 2.5" / `GEMINI_API_KEY`* | Active AI provider was switched to **OpenRouter** (`OPENROUTER_API_KEY`, `OPENROUTER_MODEL`); `models.py:136` comment and `api.js:187` fallback still mention `gemini`, and `plan_engine.py:370` has a broken dead import of `get_gemini_api_key`. | **Outdated / Stale Code** |
| `README.md` (Feature count) vs `AboutView.jsx` | Lists 6–7 application views / 6 tech stack boxes | Sidebar now has **12 application routes** (+ `/login` & Consent Gate), plus scikit-learn ML Insights, Time ROI, Productivity, Personalized Plan, OpenRouter, and WebSocket providers. | **Outdated** |
| `DataSourceBadge.jsx:14`, `Header.jsx:60`, `market.py:80` | Displays `"Live Data"` badge / *"18 live market series (yfinance/AMFI)"* | `DataSourceBadge` renders `"Live Data"` whenever historical `data_source === 'real'`, even on delayed `yfinance` stocks/forex or daily `mfapi.in` NAVs; only `FreshnessBadge` honestly distinguishes **`Live`** (< 5s WS) vs **`Delayed`** vs **`NAV updated daily`**. | **Overstates in `DataSourceBadge` / `Header`** |
| `market.py:78–79` | Returns `market_sentiment_index: 62` (`"Constructive Multi-Asset Risk Appetite"`) | **Hardcoded constant** in Python rather than a calculated market indicator. | **Demo / Hardcoded** |
| `SettingsView.jsx` / `price_providers.py` | Optional *"Upstox / Angel One SmartAPI (.env + daily token)"* provider | Validates credentials & holds daily token in memory, but **`IndianBrokerProvider.connect()` has no real Upstox/Angel One WebSocket client** implemented—only a mockable skeleton (`record_tick`). Real Finnhub/Alpaca/Twelve Data WS paths are also `NOT VERIFIED` without live API keys. | **Skeleton / `NOT VERIFIED` Live** |
| `models.py:34` | Column default `data_source_label = "Demo data (Synthetic Educational Dataset)"` | Only a fallback default on ORM model; live DB rows populate real provider strings when fetched. | **Harmless Default** |
| `AIAssistantView.jsx` (Test 26 / runtime) | OpenRouter badge `"OpenRouter: <model>"` | Works end-to-end when OpenRouter succeeds, **however** runtime `/api/assistant/status` showed configured free model `meta/muse-ember-1.1:free` produced `error_code: "empty"` and activated `Offline mode` fallback. | **Environment-Dependent / Partially `NOT VERIFIED` on Free Quota** |
