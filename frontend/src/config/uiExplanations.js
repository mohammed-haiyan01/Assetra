/**
 * Single documented config file for risk status thresholds, plain-English subtitles,
 * (i) tooltip definitions + hints, and "How to read this page" guides.
 */

export const RISK_THRESHOLDS = {
  annualized_volatility: {
    goodMax: 15,
    okayMax: 25,
    direction: 'lower',
    unit: '%',
    rule: 'Good <= 15%, Okay 15-25%, Watch out > 25%'
  },
  diversification_score: {
    goodMin: 70,
    okayMin: 45,
    direction: 'higher',
    unit: '/100',
    rule: 'Good >= 70, Okay 45-69, Watch out < 45'
  },
  sharpe_ratio: {
    goodMin: 0.7,
    okayMin: 0.25,
    direction: 'higher',
    unit: '',
    rule: 'Good >= 0.70, Okay 0.25-0.69, Watch out < 0.25'
  },
  max_drawdown: {
    goodMaxAbs: 18,
    okayMaxAbs: 30,
    direction: 'abs_lower',
    unit: '%',
    rule: 'Good <= 18% dip, Okay 18-30% dip, Watch out > 30% dip'
  },
  var_95: {
    goodMax: 1.8,
    okayMax: 3.0,
    direction: 'lower',
    unit: '%',
    rule: 'Good <= 1.8%, Okay 1.8-3.0%, Watch out > 3.0%'
  },
  herfindahl_index: {
    goodMax: 0.22,
    okayMax: 0.4,
    direction: 'lower',
    unit: '',
    rule: 'Good <= 0.22 (spread out), Okay 0.22-0.40, Watch out > 0.40'
  },
  risk_score: {
    goodMax: 35,
    okayMax: 60,
    direction: 'lower',
    unit: '/100',
    rule: 'Good <= 35 (calmer), Okay 36-60, Watch out > 60'
  },
  time_roi_pct: {
    goodMin: 70,
    okayMin: 50,
    direction: 'higher',
    unit: '%',
    rule: 'Good >= 70%, Okay 50-69%, Watch out < 50%'
  }
};

export function getStatusChip(metricKey, rawValue) {
  const cfg = RISK_THRESHOLDS[metricKey];
  const val = Number(rawValue);
  if (!cfg || Number.isNaN(val)) {
    return { label: 'Okay', tone: 'amber', rule: '' };
  }

  let status = 'Okay';
  if (cfg.direction === 'lower') {
    if (val <= cfg.goodMax) status = 'Good';
    else if (val <= cfg.okayMax) status = 'Okay';
    else status = 'Watch out';
  } else if (cfg.direction === 'higher') {
    if (val >= cfg.goodMin) status = 'Good';
    else if (val >= cfg.okayMin) status = 'Okay';
    else status = 'Watch out';
  } else if (cfg.direction === 'abs_lower') {
    const absV = Math.abs(val);
    if (absV <= cfg.goodMaxAbs) status = 'Good';
    else if (absV <= cfg.okayMaxAbs) status = 'Okay';
    else status = 'Watch out';
  }

  const tone = status === 'Good' ? 'emerald' : status === 'Okay' ? 'amber' : 'rose';
  return { label: status, tone, rule: cfg.rule };
}

export const METRIC_EXPLANATIONS = {
  backtest_value: {
    plain: 'How your starting amount would have grown over the past year using real historical prices',
    definition: 'Historical backtest value simulates buying your mix at past prices and holding to today.',
    hint: 'Higher is better, but past growth never guarantees future returns.'
  },
  todays_value: {
    plain: 'Your virtual holdings priced at the latest fetched quotes',
    definition: 'Marks your virtual share/unit counts against the latest fetched market price and live USD/INR rate.',
    hint: 'Higher is better for current virtual P&L.'
  },
  cagr: {
    plain: 'Historical CAGR (past data) from the backtest',
    definition: 'Historical Compound Annual Growth Rate from past prices only; never implies future returns.',
    hint: 'Higher reflects stronger past compounding in this backtest.'
  },
  volatility: {
    plain: 'How much your money swings up and down in a year',
    definition: 'Annualized volatility measures typical yearly price swings around the average.',
    hint: 'Lower is better for calmer, steadier rides.'
  },
  diversification: {
    plain: 'How well your money is spread across different holdings',
    definition: 'Scores 0 to 100 based on HHI concentration; mixing stocks, gold, funds, and cash cushions shocks.',
    hint: 'Higher is better (70+ means well spread).'
  },
  sharpe_ratio: {
    plain: 'How much extra growth you got for each unit of bumpiness',
    definition: 'Compares return above a 6.5% baseline rate against volatility.',
    hint: 'Higher is better (0.70+ is strong risk efficiency).'
  },
  max_drawdown: {
    plain: 'The biggest drop from a peak to a low point',
    definition: 'Shows the worst historical slump your mix would have gone through before recovering.',
    hint: 'Closer to 0% is better (smaller dip).'
  },
  var_95: {
    plain: 'Estimated worst 1-day drop on 19 out of 20 normal days',
    definition: '95% daily Value at Risk estimates a typical bad-day loss limit.',
    hint: 'Lower is better (smaller daily downside).'
  },
  hhi: {
    plain: 'Checks whether one asset dominates your whole portfolio',
    definition: 'Herfindahl-Hirschman Index: 1.0 means everything is in 1 asset; closer to 0 means evenly spread.',
    hint: 'Lower is better (0.22 or less is well diversified).'
  },
  plan_risk_score: {
    plain: 'Overall bumpiness score from 1 (calm) to 100 (very choppy)',
    definition: 'Combines 5-year volatility, worst historical dip, and crypto exposure into one easy score.',
    hint: 'Lower is calmer; pick a score matching what you can hold comfortably.'
  },
  outcome_range: {
    plain: 'Wide range of possible future values (hypothetical, not guaranteed)',
    definition: '10th percentile is a tough scenario, 50th is the middle historical path, and 90th is a strong market.',
    hint: 'Check the 10th percentile and loss chance first to see if you are comfortable.'
  },
  time_roi_total: {
    plain: 'All weekly hours you logged across every activity',
    definition: 'Total tracked time across coding, learning, meetings, and leisure.',
    hint: 'Helps spot where your week actually went.'
  },
  time_roi_productive: {
    plain: 'Hours spent on activities that produced measurable output',
    definition: 'Sum of hours where output count is greater than zero.',
    hint: 'Higher share is better for weekly output.'
  },
  time_roi_pct: {
    plain: 'Share of your tracked week that produced measurable output',
    definition: 'Calculated as Productive Hours ÷ Total Tracked Hours × 100.',
    hint: 'Higher is better (70%+ shows strong focus).'
  }
};

export const PAGE_GUIDES = {
  dashboard: {
    title: 'How to read the Dashboard',
    items: [
      'Use Beginner mode to focus on the 5 essentials: Value, Growth, Risk Level, Diversification, and Max Drawdown.',
      'Look at the Good / Okay / Watch out chips to spot strong areas or concentrated risk quickly.',
      'Backtest shows past historical growth on your starting capital, while Today’s value tracks your virtual units at the latest quotes.',
      'Switch to Detailed mode anytime to inspect Sharpe ratio, daily VaR, live watchlist, and full holdings.'
    ]
  },
  plan: {
    title: 'How to read Personalized Plan',
    items: [
      'Enter any amount from ₹1,000, pick Low / Moderate / High risk, and choose 1 to 10 years.',
      'Shorter time periods keep more money in calmer assets like Gold and diversified funds, never adding extra equity or crypto.',
      'Check Units and Leftover Cash: whole Indian shares can leave small cash unspent on smaller budgets.',
      'Click any symbol to see its 5-year chart, or Remove / Swap holdings to compare your edited plan side by side.'
    ]
  },
  risk: {
    title: 'How to read Risk Analysis',
    items: [
      'Volatility and Max Drawdown tell you how bumpy the ride can feel and how deep past dips went.',
      'Capital Weight vs. Risk Contribution shows if a small risky holding (like Crypto) drives most of your risk.',
      'In the Pearson Correlation table, numbers near 0 or negative (emerald) mean assets balance each other out during drops.'
    ]
  },
  timeRoi: {
    title: 'How to read Time ROI',
    items: [
      'Time ROI divides measurable output (tasks or topics finished) by hours spent — it is a habit metric, not money return.',
      'Activities with 0 measurable output lower your Time ROI % even if hours are high.',
      'Add, edit, or remove rows to test how shifting 2–3 hours from leisure/meetings to deep work lifts your score.'
    ]
  }
};

// UX choice: minimum total display duration (ms) for the Personalized Plan thinking stage
// so each real rule-based generation step can be read clearly instead of flashing past.
export const PLAN_THINKING_MIN_DISPLAY_MS = 2500;
export const PLAN_THINKING_MAX_WAIT_MS = 8000;

export const PLAN_THINKING_STAGES = [
  { id: 'validating', label: 'Validating inputs' },
  { id: 'mix', label: 'Choosing the asset-class mix' },
  { id: 'comparing', label: 'Comparing assets (volatility, drawdown, correlation)' },
  { id: 'caps', label: 'Applying caps' },
  { id: 'outcomes', label: 'Running the outcome range' },
  { id: 'reasons', label: 'Writing reasons' }
];

export const PLAN_RISK_OPTIONS = [
  {
    level: 'Low',
    badge: 'Calm & Steady',
    description: 'More gold and diversified funds, smaller swings, 0% crypto.',
    accent: 'emerald'
  },
  {
    level: 'Moderate',
    badge: 'Balanced Growth',
    description: 'Blend of stocks, funds, and gold for steady compounding (up to 5% crypto).',
    accent: 'cyan'
  },
  {
    level: 'High',
    badge: 'Growth Focused',
    description: 'Higher equity share with bigger swings, up to 10% crypto for longer horizons.',
    accent: 'violet'
  }
];
