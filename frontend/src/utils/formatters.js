export const CATEGORY_ORDER = [
  'Indian Stocks',
  'US Stocks',
  'Gold',
  'Mutual Funds',
  'Forex',
  'Cryptocurrencies'
];

export const CATEGORY_COLORS = {
  'Indian Stocks': '#3b82f6',
  'US Stocks': '#6366f1',
  'Gold': '#eab308',
  'Mutual Funds': '#10b981',
  'Forex': '#06b6d4',
  'Cryptocurrencies': '#f43f5e',
  'Other': '#8b5cf6'
};

export function currencySymbol(currency) {
  return (currency || 'INR').toUpperCase() === 'USD' ? '$' : '₹';
}

export function formatMoney(value, currency = 'INR', decimals = 2) {
  const num = Number(value) || 0;
  const sym = currencySymbol(currency);
  const locale = (currency || 'INR').toUpperCase() === 'USD' ? 'en-US' : 'en-IN';
  return `${sym}${num.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}`;
}

export function formatNativeAssetPrice(price, currency = 'INR') {
  const num = Number(price) || 0;
  const decimals = num < 10 ? 4 : 2;
  return formatMoney(num, currency, decimals);
}

export function formatTimeHHMMSS(isoStr) {
  if (!isoStr) return '--:--:--';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '--:--:--';
  return d.toLocaleTimeString('en-GB', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

export function computeLivePortfolioSummary(allocations = [], quotes = {}, baseCurrency = 'INR', fxRateUsdInr = 84.2) {
  const baseCcy = (baseCurrency || 'INR').toUpperCase();
  const fx = Number(fxRateUsdInr) || 84.2;

  let totalIndicative = 0;
  let totalPrev = 0;
  const perHolding = {};

  for (const al of allocations || []) {
    const q = quotes[al.symbol];
    const nativeCcy = (q?.currency || al.native_currency || 'INR').toUpperCase();
    const liveNative = Number(q?.price ?? al.native_price ?? 0);
    const prevNative = Number(q?.previous_close ?? liveNative);

    const convert = (val) => {
      if (baseCcy === 'USD' && nativeCcy === 'INR') return val / Math.max(fx, 1e-6);
      if (baseCcy === 'INR' && nativeCcy === 'USD') return val * fx;
      return val;
    };

    const liveBase = convert(liveNative);
    const prevBase = convert(prevNative);
    const units = Number(al.units || 0);
    const cashRes = Number(al.cash_residual || 0);

    const indicativeValue = units * liveBase + cashRes;
    const prevValue = units * prevBase + cashRes;
    const todayPnl = indicativeValue - prevValue;
    const todayPnlPct =
      q?.change_pct !== undefined && q?.change_pct !== null
        ? Number(q.change_pct)
        : prevBase > 0
        ? ((liveBase - prevBase) / prevBase) * 100
        : 0;

    totalIndicative += indicativeValue;
    totalPrev += prevValue;
    perHolding[al.symbol] = {
      indicativeValue,
      todayPnl,
      todayPnlPct,
      liveNative,
      nativeCurrency: nativeCcy
    };
  }

  const totalTodayPnl = totalIndicative - totalPrev;
  const totalTodayPnlPct = totalPrev > 0 ? (totalTodayPnl / totalPrev) * 100 : 0;

  return {
    indicativeCurrentValue: totalIndicative,
    todayPnlAmount: totalTodayPnl,
    todayPnlPct: totalTodayPnlPct,
    perHolding
  };
}
