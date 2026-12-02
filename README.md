# Assetra — AI-Powered Financial Analysis & Investment Simulation Platform

> **LEARN → ANALYZE → SIMULATE → UNDERSTAND**  
> An educational, decision-support platform designed to help learners and retail investors demystify financial assets, analyze investment risks quantitatively, simulate virtual portfolios without real money, compare hypothetical scenarios, and understand results through AI explanations.

---

## ⚠️ Important Educational Disclaimers & Safety Guardrails

- **Zero Real Money:** Assetra does not process, accept, or hold real currency.
- **No Trade Execution:** No live trades or broker connections exist.
- **No Guaranteed Returns:** Financial returns cannot be guaranteed. Historical simulations do not predict future market movements with certainty.
- **Academic Decision-Support:** All outputs and AI interpretations are for educational purposes, not certified financial advice.
- **Clearly Labeled Datasets:** All historical price series and market statistics are simulated educational datasets.

---

## 🏛️ Technology Stack

| Layer | Technologies | Role |
| :--- | :--- | :--- |
| **Frontend** | React 18, Tailwind CSS, Vite | Responsive FinTech dark-mode UI with sidebar navigation |
| **Data Visualization** | Recharts, Lucide React | Interactive performance curves, allocation donuts, risk bars |
| **Backend API** | Python, FastAPI, Uvicorn | High-performance RESTful API with automated `/docs` |
| **Quantitative Engine**| Pandas, NumPy | Exact mathematical calculations of CAGR, volatility, Sharpe, VaR, HHI |
| **Database** | SQLite, SQLAlchemy | Persistent storage for assets, 252-day historical prices, virtual portfolios |
| **AI Layer** | Gemini API & Offline Financial Engine | Beginner-friendly natural language interpretation of calculated metrics |

---

## 🌟 Key Application Features

### 1. Modern Financial Dashboard
- **Total Virtual Portfolio Value:** Real-time tracking of capital gains/losses based on simulated price series.
- **Asset Allocation:** Interactive Recharts Donut chart visualizing distribution across Stocks, Gold, Mutual Funds, Currencies, and Crypto.
- **Historical Performance Curve:** 252-day business day backtest chart overlaid against an equal-weighted benchmark.
- **Quantitative Risk Cards:** Volatility percentage, 95% 1-day Value at Risk (VaR), Sharpe Ratio, and Herfindahl concentration index.
- **Simulated Market Overview:** Daily top gainers, category volatility benchmarks, and saved simulation histories.

### 2. Financial Information Hub (Explore Assets)
- Categorized view across 5 major asset classes:
  - **Stocks & Equities:** Reliance, TCS, Infosys, HDFC Bank, Apple Inc.
  - **Gold & Bullion:** Sovereign Gold Bond (SGB) Benchmark, Nippon India Gold BeES ETF.
  - **Mutual Funds & ETFs:** Nifty 50 Index Fund, Parag Parikh Flexi Cap, HDFC Mid-Cap.
  - **Currencies / Forex:** USD/INR, EUR/INR.
  - **Cryptocurrencies:** Bitcoin (BTC), Ethereum (ETH), Solana (SOL).
- Detailed modal with 252-day historical price chart, P/E, 1Y volatility, 3Y CAGR, maximum drawdown, and one-click "Add to Simulator".

### 3. Quantitative Risk Analysis Engine
- **Calculated Strictly in Python:** No invented numbers.
- **Annualized Volatility (σ):** Standard deviation of daily log returns scaled by $\sqrt{252}$.
- **Value at Risk (VaR 95%):** Statistical downside threshold calculated on historical percentiles.
- **Herfindahl-Hirschman Index (HHI):** Rigorous concentration score mapped to a 0–100 Diversification Gauge.
- **Asset Risk Contribution:** Bar chart contrasting capital allocation weight against each asset's marginal variance contribution.
- **Pearson Correlation Heatmap:** Pairwise matrix displaying inverse hedges (e.g. Gold) vs high positive co-movements.

### 4. Virtual Portfolio Simulator
- Input custom virtual investment capital (e.g., ₹10,000, ₹50,000, ₹100,000).
- Dynamically adjust weights via responsive sliders and numerical inputs.
- Automatically computes virtual allocation value (Amount × Weight) and fractional units.
- **100% Allocation Validation:** Real-time validation warning with an **Auto-Balance to 100%** helper.
- Instant NumPy backtesting and persistence to SQLite database.

### 5. What-If Scenario Analysis
- Head-to-head comparison between two hypothetical strategies (e.g., Balanced All-Weather vs Aggressive High-Beta).
- Overlaid dual-line performance backtest curves.
- Delta metric table comparing CAGR, Volatility, Sharpe ratio, and Max Drawdown.
- AI-synthesized comparative summary explaining trade-offs.

### 6. AI Financial Assistant & Tutor
- Context-aware responses grounded in calculated portfolio metrics.
- Pre-populated questions:
  - *"What is portfolio diversification?"*
  - *"Why is my portfolio considered risky?"*
  - *"Explain volatility in simple terms."*
  - *"What are the risks of investing heavily in cryptocurrency?"*
- Built-in **Intelligent Financial Reasoning Engine** guarantees rich, contextual responses even without an external API key!

---

## 📁 Project Structure

```
assetra/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py              # FastAPI application & static file mount
│   │   ├── database.py          # SQLite engine & session
│   │   ├── models.py            # SQLAlchemy schema models
│   │   ├── schemas.py           # Pydantic request/response models
│   │   ├── seed_data.py         # 15 assets + 3,780 price records generator
│   │   ├── routers/
│   │   │   ├── assets.py        # Asset exploration & history
│   │   │   ├── market.py        # Market overview & category stats
│   │   │   ├── risk.py          # Portfolio risk & correlation matrix
│   │   │   ├── simulations.py   # Virtual portfolio simulator
│   │   │   ├── scenarios.py     # What-If scenario comparison
│   │   │   └── assistant.py     # AI Assistant endpoint
│   │   └── services/
│   │       ├── quant_engine.py  # Pure NumPy/Pandas financial math
│   │       └── ai_advisor.py    # LLM & offline educational reasoning
│   ├── requirements.txt         # Python dependencies
│   └── assetra.db               # SQLite database
├── frontend/
│   ├── src/
│   │   ├── components/          # Sidebar, Header, MetricCard, RiskBadge, etc.
│   │   ├── views/               # 7 distinct application views
│   │   ├── services/api.js      # Backend REST client
│   │   ├── App.jsx              # Main React state & routing
│   │   ├── main.jsx             # React DOM entry
│   │   └── index.css            # Tailwind & dark theme styling
│   ├── dist/                    # Production compiled bundle
│   ├── package.json             # NPM dependencies
│   ├── vite.config.js           # Vite dev server configuration
│   └── tailwind.config.js       # Tailwind FinTech color tokens
└── README.md
```

---

## 🚀 Installation & Running Locally

### Prerequisites
- **Python 3.10+**
- **Node.js 18+ & npm**

### Method 1: Single-Command Full-Stack Run (Recommended)

Because the frontend is pre-built into `frontend/dist`, running the FastAPI server serves both the REST API and the React web app from a single port!

```bash
# 1. Navigate to backend
cd backend

# 2. Install dependencies (if not already installed)
pip install -r requirements.txt

# 3. Launch server
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Open your browser to:
- **Interactive Web App:** `http://localhost:8000`
- **Interactive Swagger API Docs:** `http://localhost:8000/docs`

---

### Method 2: Development Mode (Vite Hot-Reload)

To edit React components with instant hot module replacement:

**Terminal 1 (Backend):**
```bash
cd backend
uvicorn app.main:app --reload --port 8000
```

**Terminal 2 (Frontend):**
```bash
cd frontend
npm install
npm run dev
```

Open your browser to `http://localhost:3000`. API requests are automatically proxied to port 8000.

---

## 🧠 Optional: Enabling Google Gemini API

The platform includes a built-in Intelligent Educational Financial Reasoning Engine that works 100% offline without any API keys.

If you want live generative responses from Google Gemini 2.5:
1. Obtain an API key from [Google AI Studio](https://aistudio.google.com/).
2. Set the environment variable:
   ```bash
   # Windows PowerShell
   $env:GEMINI_API_KEY = "your-api-key-here"

   # Windows Command Prompt
   set GEMINI_API_KEY=your-api-key-here

   # Linux / macOS
   export GEMINI_API_KEY="your-api-key-here"
   ```
3. Restart the backend server.

---

## 📊 Quantitative Formulas Reference

1. **Compound Annual Growth Rate (CAGR):**
   $$\text{CAGR} = \left(\frac{P_{\text{end}}}{P_{\text{start}}}\right)^{\frac{252}{N}} - 1$$

2. **Annualized Volatility:**
   $$\sigma_{\text{ann}} = \text{std}(r_{\text{daily}}) \times \sqrt{252} \times 100\%$$

3. **Sharpe Ratio:**
   $$\text{Sharpe} = \frac{\text{CAGR} - R_f}{\sigma_{\text{ann}}}$$
   *(where $R_f = 6.5\%$ sovereign benchmark)*

4. **Herfindahl-Hirschman Concentration Index (HHI):**
   $$\text{HHI} = \sum_{i=1}^k w_i^2 \quad \text{where} \quad \sum w_i = 1$$

5. **Value at Risk (VaR 95% 1-Day):**
   $$\text{VaR}_{95\%} = -\text{Percentile}_{5\%}(r_p) \times \text{Portfolio Value}$$

---

## 🎓 Educational License
Assetra is open-source educational software created for academic instruction, student demonstrations, and financial literacy.
