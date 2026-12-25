// Server-only: talks to data providers. Keys never leave the server.
import type { Candle } from './indicators';
import type { Market, Timeframe } from './markets';

export class DataError extends Error {
  constructor(message: string, public status = 502, public code = 'upstream') {
    super(message);
  }
}

export async function getJson(url: string, name: string, revalidate = 30): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { 'User-Agent': 'trade4life' },
      signal: AbortSignal.timeout(8000),
      next: { revalidate },
    } as RequestInit);
  } catch {
    throw new DataError(`${name} did not respond.`);
  }
  // Never include the URL in errors: it can carry an API key.
  if (!res.ok) throw new DataError(`${name} returned ${res.status}.`, res.status === 404 ? 404 : 502);
  return res.json();
}

const SECONDS: Record<Timeframe, number> = { '15m': 900, '1h': 3600, '1d': 86400 };
const TWELVE: Record<Timeframe, string> = { '15m': '15min', '1h': '1h', '1d': '1day' };

/** Candles oldest first, `time` in UTC seconds. */
export async function getCandles(market: Market, tf: Timeframe): Promise<{ candles: Candle[]; source: string }> {
  if (market.kind === 'crypto') {
    const rows = await getJson(
      `https://api.exchange.coinbase.com/products/${encodeURIComponent(market.symbol)}/candles?granularity=${SECONDS[tf]}`,
      'Coinbase',
    );
    if (!Array.isArray(rows) || rows.length === 0) throw new DataError('No candles for this market.', 404);
    const candles = (rows as number[][])
      .map(([time, low, high, open, close, volume]) => ({ time, open, high, low, close, volume }))
      .sort((a, b) => a.time - b.time);
    return { candles, source: 'Coinbase Exchange' };
  }

  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) throw new DataError('Stock and FX candles need TWELVEDATA_API_KEY.', 503, 'needs-key');
  const symbol = market.kind === 'fx' ? market.symbol.replace('-', '/') : market.symbol;
  const body = await getJson(
    `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${TWELVE[tf]}&outputsize=300&timezone=UTC&apikey=${key}`,
    'Twelve Data',
    60,
  );
  if (!Array.isArray(body.values)) throw new DataError('Twelve Data has no candles for this market.', 404);
  const candles = twelveCandles(body.values);
  return { candles, source: 'Twelve Data' };
}

export const INTERVAL = SECONDS;

/** Candles from `from` (UTC seconds) onwards, one provider page at a time, oldest first. */
export async function getCandlePage(market: Market, tf: Timeframe, from: number): Promise<{ candles: Candle[]; next: number }> {
  const step = SECONDS[tf];
  if (market.kind === 'crypto') {
    const end = from + step * 299;
    const iso = (t: number) => new Date(t * 1000).toISOString();
    const rows = await getJson(
      `https://api.exchange.coinbase.com/products/${encodeURIComponent(market.symbol)}/candles?granularity=${step}&start=${iso(from)}&end=${iso(end)}`,
      'Coinbase',
    );
    if (!Array.isArray(rows)) throw new DataError('Coinbase sent an unexpected reply.');
    const candles = (rows as number[][])
      .map(([time, low, high, open, close, volume]) => ({ time, open, high, low, close, volume }))
      .filter((c) => c.time >= from)
      .sort((a, b) => a.time - b.time);
    return { candles, next: end + step };
  }
  const key = process.env.TWELVEDATA_API_KEY;
  if (!key) throw new DataError('Stock and FX candles need TWELVEDATA_API_KEY.', 503, 'needs-key');
  const symbol = market.kind === 'fx' ? market.symbol.replace('-', '/') : market.symbol;
  const start = new Date(from * 1000).toISOString().slice(0, 19).replace('T', ' ');
  const body = await getJson(
    `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${TWELVE[tf]}&start_date=${encodeURIComponent(start)}&outputsize=5000&order=ASC&timezone=UTC&apikey=${key}`,
    'Twelve Data',
    60,
  );
  if (!Array.isArray(body.values)) throw new DataError('Twelve Data has no candles for this market.', 404);
  const candles = twelveCandles(body.values);
  const last = candles.at(-1)?.time;
  // A short page means we have reached the present.
  return { candles, next: candles.length < 5000 || last === undefined ? Infinity : last + step };
}

function twelveCandles(values: any[]): Candle[] {
  return values
    .map((v) => ({
      time: Date.parse(`${v.datetime.replace(' ', 'T')}${v.datetime.length > 10 ? 'Z' : 'T00:00:00Z'}`) / 1000,
      open: Number(v.open),
      high: Number(v.high),
      low: Number(v.low),
      close: Number(v.close),
      volume: Number(v.volume ?? 0),
    }))
    .sort((a, b) => a.time - b.time);
}

/** `time` is when the price applies, in UTC seconds. */
export type Quote = { price: number; changePct: number; source: string; time: number };

export async function getQuote(market: Market): Promise<Quote> {
  const key = process.env.FINNHUB_API_KEY;
  if (market.kind === 'stock' && key) {
    const q = await getJson(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(market.symbol)}&token=${key}`, 'Finnhub');
    if (!q.c) throw new DataError('No quote for this symbol.', 404);
    return { price: q.c, changePct: q.dp ?? 0, source: 'Finnhub', time: q.t || Math.floor(Date.now() / 1000) };
  }
  const { candles, source } = await getCandles(market, '1d');
  if (candles.length < 2) throw new DataError('Not enough data for a quote.', 404);
  const [prev, last] = candles.slice(-2);
  return { price: last.close, changePct: ((last.close - prev.close) / prev.close) * 100, source, time: Math.floor(Date.now() / 1000) };
}

export function errorResponse(e: unknown): Response {
  const err = e instanceof DataError ? e : new DataError('Something went wrong.', 500, 'internal');
  return Response.json({ error: err.message, code: err.code }, { status: err.status });
}
