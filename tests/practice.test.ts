import { describe, expect, it } from 'vitest';
import { grade, netResult, positionSize, type Call } from '@/lib/practice';

const trade = { side: 'long' as const, qty: 5, entry: 100, fees: 2 };
const call: Call = { id: '1', market: 'BTC-USD', timeframe: '1h', bias: 'bullish', trigger: 101, target: 110, invalidation: 95, createdAt: 10, status: 'waiting' };
const c = (time: number, low: number, high: number) => ({ time, low, high, open: low, close: high, volume: 0 });

describe('journal', () => {
  // The acceptance examples from the original design brief.
  it('nets fees against the result', () => {
    expect(netResult({ ...trade, exit: 103 })).toBe(13);
    expect(netResult({ ...trade, exit: 100 })).toBe(-2);
    expect(netResult(trade)).toBeNull();
  });
  it('inverts shorts', () => {
    expect(netResult({ ...trade, side: 'short', exit: 103 })).toBe(-17);
  });
  it('sizes a position from the stop', () => {
    expect(positionSize(1000, 1, 100, 95, 115)).toMatchObject({ riskAmount: 10, units: 2, value: 200, rewardRisk: 3 });
    expect(positionSize(1000, 1, 100, 100)).toBeNull();
  });
});

describe('scorecard', () => {
  const before = c(10, 99, 100);
  it('ignores the candle the call was made on', () => {
    expect(grade(call, [c(10, 90, 120)])).toBe('waiting');
  });
  it('requires the trigger before a hit', () => {
    expect(grade(call, [before, c(11, 99, 102), c(12, 103, 111)])).toBe('target hit');
    expect(grade(call, [before, c(11, 94, 100)])).toBe('never triggered');
  });
  it('counts an ambiguous candle against the call', () => {
    expect(grade(call, [before, c(11, 94, 112)])).toBe('invalidated');
  });
  it('will not grade across a gap in history', () => {
    expect(grade(call, [c(50, 99, 120)])).toBe('too old to grade');
  });
});
