import { describe, expect, it } from 'vitest';
import { SESSIONS, correlation, crossed, journalStats, sessionState } from '@/lib/tools';
import { cleanHistory, toReply } from '@/lib/workspace';

const trade = (i: number, exit: number) => ({ id: `${i}`, symbol: 'X', side: 'long' as const, qty: 1, entry: 100, exit, fees: 0, reason: '', openedAt: i });

describe('journalStats', () => {
  it('measures expectancy, profit factor and drawdown in trade order', () => {
    const s = journalStats([trade(3, 130), trade(1, 110), trade(2, 80)]);
    expect(s.curve).toEqual([0, 10, -10, 20]);
    expect(s.maxDrawdown).toBe(20);
    expect(s.profitFactor).toBe(2);
    expect(s.expectancy).toBeCloseTo(20 / 3);
  });
});

describe('sessions, correlation and alerts', () => {
  const london = SESSIONS.find((s) => s.city === 'London')!;
  it('follows daylight saving', () => expect(sessionState(london, new Date('2026-07-01T07:30:00Z'))).toEqual({ time: '08:30', open: true }));
  it('is closed at the weekend', () => expect(sessionState(london, new Date('2026-12-26T12:00:00Z')).open).toBe(false));
  it('is 1 for identical moves and null when there is too little data', () => {
    const a = Array.from({ length: 20 }, (_, i) => ({ time: i, close: 100 + (i % 3) * 5 }));
    expect(correlation(a, a)).toBeCloseTo(1);
    expect(correlation(a.slice(0, 5), a)).toBeNull();
  });
  it('fires an alert only once', () => {
    const a = { id: '1', symbol: 'X', above: true, level: 10 };
    expect(crossed(a, 10)).toBe(true);
    expect(crossed({ ...a, firedAt: 1 }, 11)).toBe(false);
  });
});

describe('workspace', () => {
  it('drops malformed history', () => expect(cleanHistory([{ role: 'system', text: 'x' }, null, { role: 'user', text: 'hi' }])).toEqual([{ role: 'user', text: 'hi' }]));
  it('rejects an empty reply', () => expect(() => toReply({})).toThrow());
});
