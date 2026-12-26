// Server-only: gathers the figures a chat reply may state. Code calculates them; the model only refers to them.
import { getCandles } from './data';
import { snapshot, type Candle } from './indicators';
import { MARKETS, resolveMarket, type Market, type Timeframe } from './markets';
import { batchQuotes } from './quotes';
import { getNews, quoteFor } from './sources';
import { detectMarkets, type Evidence, type Fact, type Facts } from './workspace';

const NAMES: Record<Timeframe, string> = { '15m': '15-minute', '1h': 'hourly', '1d': 'daily' };

/** Every indicator of one timeframe as a fact with its source, time and formula. */
export function factsFrom(symbol: string, tf: Timeframe, candles: Candle[], source: string): Facts {
  const s = snapshot(candles);
  if (!s) return {};
  const time = candles.at(-1)!.time;
  const facts: Facts = {};
  const add = (id: string, value: number | null | undefined, kind: Fact['kind'], label: string, formula: string) => {
    if (typeof value === 'number' && Number.isFinite(value)) facts[id] = { value, kind, label: `${symbol} ${label}`, source, time, formula };
  };
  const at = `${symbol}.${tf}`;
  const name = NAMES[tf];
  if (tf === '1h') add(`${symbol}.last`, s.last, 'price', 'latest price', 'Close of the newest hourly candle, which may still be forming.');
  if (tf === '1d') add(`${symbol}.change`, s.changePct, 'percent', 'change today', '(latest close − previous daily close) ÷ previous daily close.');
  add(`${at}.ema20`, s.ema20, 'price', `20 ${name} average`, 'Exponential average of 20 closes, seeded with a simple average.');
  add(`${at}.ema50`, s.ema50, 'price', `50 ${name} average`, 'Exponential average of 50 closes, seeded with a simple average.');
  add(`${at}.rsi`, s.rsi14, 'number', `${name} RSI`, 'Wilder’s RSI over 14 candles. Above 70 is stretched up, under 30 stretched down.');
  add(`${at}.atr`, s.atr14, 'price', `${name} average range`, 'Wilder’s average true range over 14 candles.');
  s.support.forEach((v, i) => add(`${at}.support${i + 1}`, v, 'price', `${name} support ${i + 1}`, 'Swing low: the lowest of seven candles, below the latest close.'));
  s.resistance.forEach((v, i) => add(`${at}.resistance${i + 1}`, v, 'price', `${name} resistance ${i + 1}`, 'Swing high: the highest of seven candles, above the latest close.'));
  return facts;
}

async function overview(): Promise<Evidence> {
  const quotes = await batchQuotes(MARKETS.map((m) => m.symbol), quoteFor, Boolean(process.env.TWELVEDATA_API_KEY));
  const facts: Facts = {};
  const notes: string[] = [];
  for (const [symbol, q] of Object.entries(quotes)) {
    if (!('price' in q)) {
      notes.push(`${symbol}: ${q.error}`);
      continue;
    }
    const common = { source: q.source, time: q.time };
    facts[`${symbol}.last`] = { ...common, value: q.price, kind: 'price', label: `${symbol} latest price`, formula: 'Latest price from the source.' };
    facts[`${symbol}.change`] = { ...common, value: q.changePct, kind: 'percent', label: `${symbol} change today`, formula: '(latest price − previous close) ÷ previous close.' };
  }
  return { facts, headlines: [], markets: [], notes };
}

/** Figures for up to three markets. A source that fails is named in `notes` and never blocks the reply. */
export async function gather(message: string, attached: unknown[]): Promise<Evidence> {
  const wanted = [...detectMarkets(message), ...attached.map(resolveMarket).filter((m): m is Market => m !== null)];
  const markets = [...new Map(wanted.map((m) => [m.symbol, m])).values()].slice(0, 3);
  if (!markets.length) return overview();

  const facts: Facts = {};
  const notes: string[] = [];
  const loads = markets.flatMap((m) =>
    (['1h', '1d'] as const).map(async (tf) => {
      try {
        const { candles, source } = await getCandles(m, tf);
        Object.assign(facts, factsFrom(m.symbol, tf, candles, source));
      } catch (e) {
        notes.push(`${m.symbol} ${NAMES[tf]} candles: ${e instanceof Error ? e.message : 'unavailable'}`);
      }
    }),
  );
  const news = getNews(markets[0]).catch(() => {
    notes.push('Headlines: unavailable');
    return [];
  });
  await Promise.all(loads);
  const headlines = (await news).slice(0, 5).map((n, i) => ({ id: `N${i + 1}`, ...n }));
  return { facts, headlines, markets: markets.map((m) => m.symbol), notes };
}
