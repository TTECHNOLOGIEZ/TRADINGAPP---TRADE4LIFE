import { describe, expect, it } from 'vitest';
import { nearest, place, ridges, type View } from '@/lib/terrain';

const candles = Array.from({ length: 60 }, (_, i) => ({ time: i, open: i, close: i + 1, high: i + 2, low: i - 1, volume: 1 }));
const view: View = { width: 800, height: 380, yaw: 0, pitch: 0.3, hover: null };

describe('terrain', () => {
  it('uses one scale from 0 to 1, front ridge being the closes', () => {
    const rows = ridges(candles);
    expect(rows[0][0]).toBe(0);
    expect(rows[0][59]).toBe(1);
    expect(rows.every((r) => r.length === 60 && r.every((v) => v >= 0 && v <= 1))).toBe(true);
  });
  it('stays level for a flat series', () => {
    expect(ridges(candles.map((c) => ({ ...c, close: 5 })))[0][10]).toBe(0.5);
  });
  it('draws higher prices higher and finds the candle under the pointer', () => {
    expect(place(view, 0, 1, 0).y).toBeLessThan(place(view, 0, 0, 0).y);
    const front = ridges(candles)[0];
    expect(nearest(view, 60, -50, front)).toBe(0);
    expect(nearest(view, 60, 900, front)).toBe(59);
  });
});
