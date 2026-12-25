import type { Candle } from './indicators';

export type Plan = { type: 'none' } | { type: 'update'; from: number } | { type: 'reset' };

const same = (a: Candle, b: Candle) => a.time === b.time && a.open === b.open && a.high === b.high && a.low === b.low && a.close === b.close;

/**
 * How to move a chart from `prev` to `next`. Changes at or after the last shown candle can be applied
 * one bar at a time, which keeps zoom and pan; anything older needs the data set again.
 */
export function planUpdate(prev: Candle[], next: Candle[]): Plan {
  const last = prev.at(-1);
  if (!last) return { type: 'reset' };
  const at = next.findIndex((c) => c.time === last.time);
  if (at < 0) return { type: 'reset' };
  // A sliding window drops old candles from the front; the overlap must still match.
  const offset = prev.length - 1 - at;
  if (offset < 0) return { type: 'reset' };
  for (let i = 0; i < at; i++) if (!same(prev[i + offset], next[i])) return { type: 'reset' };
  if (same(last, next[at])) return at === next.length - 1 ? { type: 'none' } : { type: 'update', from: at + 1 };
  return { type: 'update', from: at };
}
