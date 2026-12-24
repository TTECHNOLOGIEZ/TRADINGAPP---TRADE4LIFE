export type Kind = 'crypto' | 'stock' | 'fx';
export type Market = { symbol: string; name: string; kind: Kind };

export const MARKETS: Market[] = [
  { symbol: 'BTC-USD', name: 'Bitcoin', kind: 'crypto' },
  { symbol: 'ETH-USD', name: 'Ethereum', kind: 'crypto' },
  { symbol: 'SOL-USD', name: 'Solana', kind: 'crypto' },
  { symbol: 'XRP-USD', name: 'XRP', kind: 'crypto' },
  { symbol: 'AAPL', name: 'Apple', kind: 'stock' },
  { symbol: 'NVDA', name: 'NVIDIA', kind: 'stock' },
  { symbol: 'TSLA', name: 'Tesla', kind: 'stock' },
  { symbol: 'SPY', name: 'S&P 500 ETF', kind: 'stock' },
  { symbol: 'EUR-USD', name: 'Euro / US dollar', kind: 'fx' },
  { symbol: 'GBP-USD', name: 'Pound / US dollar', kind: 'fx' },
];

export const TIMEFRAMES = ['15m', '1h', '1d'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];
export const isTimeframe = (v: unknown): v is Timeframe => TIMEFRAMES.includes(v as Timeframe);

const FIAT = ['USD', 'GBP', 'EUR', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD'];

/** Turns user or model input ("btcusdt", "NASDAQ:AAPL", "EUR/USD") into a market, or null. */
export function resolveMarket(input: unknown): Market | null {
  if (typeof input !== 'string') return null;
  let s = input.trim().toUpperCase().replace(/^[A-Z]+:/, '').replace(/[/_ ]/g, '-');
  s = s.replace(/-?USDT$/, '-USD');
  if (/^[A-Z]{6}$/.test(s) && FIAT.includes(s.slice(0, 3)) && FIAT.includes(s.slice(3))) s = `${s.slice(0, 3)}-${s.slice(3)}`;
  if (/^[A-Z0-9]{2,6}USD$/.test(s)) s = `${s.slice(0, -3)}-USD`;

  const known = MARKETS.find((m) => m.symbol === s || m.symbol === `${s}-USD` || m.name.toUpperCase() === s);
  if (known) return known;

  const pair = s.match(/^([A-Z0-9]{2,10})-(USD|GBP|EUR|JPY|CHF|AUD|CAD|NZD)$/);
  if (pair) {
    const [, base] = pair;
    return { symbol: s, name: s, kind: FIAT.includes(base) ? 'fx' : 'crypto' };
  }
  return /^[A-Z]{1,5}(\.[A-Z])?$/.test(s) ? { symbol: s, name: s, kind: 'stock' } : null;
}
