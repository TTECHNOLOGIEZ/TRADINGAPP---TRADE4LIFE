import { isTimeframe, resolveMarket } from './markets';
import type { Call } from './practice';

export const MAX_GRADE = 20;

const positive = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0;

export function parseCalls(body: any): Call[] | null {
  const calls = body?.calls;
  if (!Array.isArray(calls) || calls.length === 0 || calls.length > MAX_GRADE) return null;
  const ok = calls.every(
    (c) =>
      typeof c?.id === 'string' && c.id.length <= 80 && resolveMarket(c.market) && isTimeframe(c.timeframe) &&
      (c.bias === 'bullish' || c.bias === 'bearish') && [c.trigger, c.target, c.invalidation, c.createdAt].every(positive),
  );
  return ok ? calls : null;
}
