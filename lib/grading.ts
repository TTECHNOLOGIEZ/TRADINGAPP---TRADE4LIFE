// Grades a call on closed candles fetched from the moment it was made.
import { getCandlePage, INTERVAL } from './data';
import type { Candle } from './indicators';
import { isTimeframe, resolveMarket, type Market, type Timeframe } from './markets';
import { grade, isFinal, type Call, type Status } from './practice';

type Page = (market: Market, tf: Timeframe, from: number) => Promise<{ candles: Candle[]; next: number }>;

/**
 * Pages forward until the call is settled, the present is reached or the page budget runs out.
 * A budget shared between calls keeps one request from hammering the provider.
 */
export async function gradeFromStart(call: Call, budget = { pages: 40 }, now = Date.now() / 1000, page: Page = getCandlePage): Promise<Status> {
  const market = resolveMarket(call.market);
  if (!market || !isTimeframe(call.timeframe)) return call.status;
  const step = INTERVAL[call.timeframe];
  const candles: Candle[] = [];
  let status: Status = call.status;
  let from = call.createdAt;
  while (from <= now && budget.pages > 0) {
    budget.pages--;
    const result = await page(market, call.timeframe, from);
    // A forming candle can still touch the other level, so only closed ones count.
    candles.push(...result.candles.filter((c) => c.time + step <= now));
    status = grade(call, candles);
    // "Too old" means the provider has no history that far back; anything settled is done.
    if (isFinal(status)) break;
    from = result.next;
  }
  return status;
}
