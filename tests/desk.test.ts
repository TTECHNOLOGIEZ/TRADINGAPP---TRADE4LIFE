import { describe, expect, it } from 'vitest';
import { makeAlert, reached } from '@/lib/alerts';
import { toMarkets, toMood } from '@/lib/pulse';

const stat = (open: number, last: number, volume: number) => ({ stats_24hour: { open: String(open), last: String(last), volume: String(volume) } });

describe('pulse', () => {
  it('keeps liquid dollar pairs, biggest first, without pegged coins', () => {
    const list = toMarkets({
      'AAA-USD': stat(10, 11, 200_000),
      'BTC-USD': stat(100, 90, 1_000_000),
      'USDT-USD': stat(1, 1.0002, 9e9),
      'BTC-EUR': stat(100, 90, 9e9),
      'TINY-USD': stat(1, 2, 10),
      'BAD-USD': { stats_24hour: {} },
    });
    expect(list.map((m) => m.symbol)).toEqual(['BTC-USD', 'AAA-USD']);
    expect(list[0].changePct).toBeCloseTo(-10);
  });
  it('rejects a malformed mood reply', () => {
    expect(toMood({ data: [{ value: '13', value_classification: 'Extreme Fear', timestamp: '1' }] })).toMatchObject({ value: 13, previous: null });
    expect(toMood({ data: [] })).toBeNull();
    expect(toMood(null)).toBeNull();
  });
});

describe('alerts', () => {
  it('picks the side from the current price and fires once reached', () => {
    const up = makeAlert('BTC-USD', 110, 100)!;
    expect(up.side).toBe('above');
    expect([reached(up, 109), reached(up, 110)]).toEqual([false, true]);
    const down = makeAlert('BTC-USD', 90, 100)!;
    expect([reached(down, 91), reached(down, 89)]).toEqual([false, true]);
    expect(makeAlert('BTC-USD', 100, 100)).toBeNull();
  });
});
