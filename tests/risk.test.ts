import { describe, expect, it } from 'vitest';
import { DEFAULT_LIMITS, LOOSEN_DELAY_MS, applyDue, requestLimits, reviewEntry, type Order, type RiskState, type Verdict } from '../lib/risk';

const base: RiskState = {
  equity: 10000,
  peakEquity: 10000,
  startOfDayEquity: 10000,
  positions: [],
  killSwitch: 'off',
  limits: DEFAULT_LIMITS,
  pending: null,
};

const btc: Order = { symbol: 'BTC-USD', kind: 'crypto', side: 'buy', entry: 100, stop: 95, dataAgeBars: 0, daysToEarnings: null };

const reasonsOf = (v: Verdict): string[] => (v.approved ? [] : v.reasons);

describe('risk officer sizing', () => {
  it('sizes so that a stop-out loses exactly 1% of equity', () => {
    const v = reviewEntry(btc, base, 0);
    expect(v).toEqual({ approved: true, quantity: 20, cappedByLeverage: false });
    if (v.approved) expect(v.quantity * (btc.entry - btc.stop)).toBeCloseTo(100);
  });

  it('caps size at maximum leverage instead of rejecting the trade', () => {
    const tight: Order = { ...btc, entry: 10, stop: 9.99 };
    const v = reviewEntry(tight, base, 0);
    expect(v.approved).toBe(true);
    if (v.approved) {
      expect(v.cappedByLeverage).toBe(true);
      expect(v.quantity * tight.entry).toBeCloseTo(base.equity);
    }
  });

  it('rejects a stop on the wrong side of entry', () => {
    expect(reasonsOf(reviewEntry({ ...btc, stop: 105 }, base, 0))).toContain('invalid-stop');
    expect(reasonsOf(reviewEntry({ ...btc, side: 'sell', stop: 95 }, base, 0))).toContain('invalid-stop');
  });
});

describe('risk officer halts', () => {
  it('stops new entries after a 3% loss from the start of the day', () => {
    expect(reasonsOf(reviewEntry(btc, { ...base, equity: 9600 }, 0))).toContain('daily-stop');
  });

  it('halts at a 10% drawdown from peak equity', () => {
    expect(reasonsOf(reviewEntry(btc, { ...base, peakEquity: 12000, equity: 10700 }, 0))).toContain('drawdown-halt');
  });

  it('the kill switch stops every new entry', () => {
    expect(reasonsOf(reviewEntry(btc, { ...base, killSwitch: 'stop-new' }, 0))).toContain('kill-switch');
    expect(reasonsOf(reviewEntry(btc, { ...base, killSwitch: 'close-all' }, 0))).toContain('kill-switch');
  });

  it('reports every reason that applies, not just the first', () => {
    const v = reviewEntry({ ...btc, dataAgeBars: 9 }, { ...base, killSwitch: 'stop-new' }, 0);
    expect(reasonsOf(v)).toEqual(expect.arrayContaining(['kill-switch', 'stale-data']));
  });
});

describe('risk officer positions and data', () => {
  const five = Array.from({ length: 5 }, (_, i) => ({ symbol: `X${i}`, side: 'long' as const, unrealizedPnl: 10 }));

  it('limits the number of open positions', () => {
    expect(reasonsOf(reviewEntry(btc, { ...base, positions: five }, 0))).toContain('max-positions');
  });

  it('allows adding to a winning position but not to a losing one', () => {
    const winner = [{ symbol: 'BTC-USD', side: 'long' as const, unrealizedPnl: 50 }];
    const loser = [{ symbol: 'BTC-USD', side: 'long' as const, unrealizedPnl: -50 }];
    expect(reviewEntry(btc, { ...base, positions: winner }, 0).approved).toBe(true);
    expect(reasonsOf(reviewEntry(btc, { ...base, positions: loser }, 0))).toContain('adding-to-loser');
  });

  it('rejects stale data', () => {
    expect(reasonsOf(reviewEntry({ ...btc, dataAgeBars: 3 }, base, 0))).toContain('stale-data');
  });

  it('blocks new stock entries near earnings, but not crypto', () => {
    const stock: Order = { ...btc, kind: 'stock', daysToEarnings: 1 };
    expect(reasonsOf(reviewEntry(stock, base, 0))).toContain('earnings-blackout');
    expect(reviewEntry({ ...btc, daysToEarnings: 1 }, base, 0).approved).toBe(true);
  });
});

describe('risk officer limit changes', () => {
  it('tightening a limit applies at once', () => {
    const s = requestLimits(base, { riskPerTradePct: 0.5 }, 0);
    expect(s.limits.riskPerTradePct).toBe(0.5);
    expect(s.pending).toBeNull();
  });

  it('loosening a limit waits 24 hours', () => {
    const s = requestLimits(base, { riskPerTradePct: 2 }, 0);
    expect(s.limits.riskPerTradePct).toBe(1);
    expect(applyDue(s, LOOSEN_DELAY_MS - 1).limits.riskPerTradePct).toBe(1);
    expect(applyDue(s, LOOSEN_DELAY_MS).limits.riskPerTradePct).toBe(2);
  });

  it('raising the earnings blackout is a tightening and applies at once', () => {
    const s = requestLimits(base, { earningsBlackoutDays: 5 }, 0);
    expect(s.limits.earningsBlackoutDays).toBe(5);
    expect(s.pending).toBeNull();
  });

  it('a tightening cancels a queued loosening of the same limit', () => {
    const queued = requestLimits(base, { riskPerTradePct: 2 }, 0);
    const s = requestLimits(queued, { riskPerTradePct: 0.5 }, 1000);
    expect(s.limits.riskPerTradePct).toBe(0.5);
    expect(s.pending).toBeNull();
  });

  it('a queued loosening is not used for a new order before it takes effect', () => {
    const queued = requestLimits(base, { maxLeverage: 2 }, 0);
    const tight: Order = { ...btc, entry: 10, stop: 9.99 };
    const v = reviewEntry(tight, queued, 1);
    expect(v.approved && v.quantity * tight.entry).toBeCloseTo(base.equity);
  });
});
