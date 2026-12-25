import { DataError, type Quote } from './data';
import { resolveMarket, type Market } from './markets';

export type QuoteResult = (Quote | { error: string; code: string }) & { chartOnly: boolean };

/** One result per symbol: a failing market never hides the others. */
export async function batchQuotes(
  symbols: string[],
  quote: (m: Market) => Promise<Quote>,
  hasCandleKey: boolean,
): Promise<Record<string, QuoteResult>> {
  const entries = await Promise.all(
    [...new Set(symbols)].map(async (symbol): Promise<[string, QuoteResult]> => {
      const market = resolveMarket(symbol);
      if (!market) return [symbol, { error: 'Unknown symbol.', code: 'bad-request', chartOnly: false }];
      const chartOnly = market.kind !== 'crypto' && !hasCandleKey;
      try {
        return [symbol, { ...(await quote(market)), chartOnly }];
      } catch (e) {
        const err = e instanceof DataError ? e : new DataError('Something went wrong.', 500, 'internal');
        return [symbol, { error: err.message, code: err.code, chartOnly }];
      }
    }),
  );
  return Object.fromEntries(entries);
}
