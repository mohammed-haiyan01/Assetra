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
