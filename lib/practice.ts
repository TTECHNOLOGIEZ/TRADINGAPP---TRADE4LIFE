// Pure rules for the journal, position sizing and the AI scorecard.
import type { Candle } from './indicators';

export type Side = 'long' | 'short';
export type Trade = { id: string; symbol: string; side: Side; qty: number; entry: number; stop?: number; exit?: number; fees: number; reason: string; openedAt: number };

/** Net result of a closed practice trade; null while it is still open. */
export function netResult(t: Pick<Trade, 'side' | 'qty' | 'entry' | 'exit' | 'fees'>): number | null {
  if (t.exit === undefined) return null;
  return (t.exit - t.entry) * t.qty * (t.side === 'long' ? 1 : -1) - t.fees;
}

export function positionSize(account: number, riskPct: number, entry: number, stop: number, target?: number) {
  const perUnit = Math.abs(entry - stop);
  if (!(account > 0 && riskPct > 0 && entry > 0 && stop > 0 && perUnit > 0)) return null;
  const riskAmount = (account * riskPct) / 100;
  const units = riskAmount / perUnit;
  return { riskAmount, units, value: units * entry, rewardRisk: target ? Math.abs(target - entry) / perUnit : null };
}

export type Status = 'waiting' | 'open' | 'target hit' | 'invalidated' | 'never triggered' | 'too old to grade';
export type Call = {
  id: string;
  market: string;
  timeframe: string;
  bias: 'bullish' | 'bearish';
  trigger: number;
  target: number;
  invalidation: number;
  createdAt: number;
  status: Status;
};

export const isFinal = (s: Status) => s !== 'waiting' && s !== 'open';

/**
 * Grades a call on candles that started after it was made. It must trigger first.
 * If one candle touches both target and invalidation, the order is unknown, so it counts against the call.
 */
export function grade(call: Call, candles: Candle[]): Status {
  if (candles.length === 0) return call.status;
  if (candles[0].time > call.createdAt) return 'too old to grade';
  const up = call.bias === 'bullish';
  let triggered = false;
  for (const c of candles) {
    if (c.time <= call.createdAt) continue;
    const failed = up ? c.low <= call.invalidation : c.high >= call.invalidation;
    if (!triggered) {
      triggered = up ? c.high >= call.trigger : c.low <= call.trigger;
      if (!triggered) {
        if (failed) return 'never triggered';
        continue;
      }
    }
    if (failed) return 'invalidated';
    if (up ? c.high >= call.target : c.low <= call.target) return 'target hit';
  }
  return triggered ? 'open' : 'waiting';
}
