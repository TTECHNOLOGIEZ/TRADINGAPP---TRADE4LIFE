// Second layer of indicators: trend strength, volatility position and participation.
import type { Candle } from './indicators';

export type Depth = {
  /** 0-100. Above 25 suggests a real trend, below 20 a range. */
  adx14: number | null;
  /** Where price sits inside its Bollinger bands: 0 is the lower band, 100 the upper. */
  bandPosition: number | null;
  /** Last finished candle's volume against the 20 before it. 1 is normal. */
  relativeVolume: number | null;
  regime: 'trending' | 'ranging' | 'unclear';
};

/** Wilder's average directional index. True range cancels out of the ratio, so it is not needed. */
export function adx(candles: Candle[], period = 14): number | null {
  if (candles.length < period * 2 + 1) return null;
  let plus = 0;
  let minus = 0;
  let out = 0;
  for (let i = 1; i < candles.length; i++) {
    const up = candles[i].high - candles[i - 1].high;
    const down = candles[i - 1].low - candles[i].low;
    plus += (up > down && up > 0 ? up : 0) - (i > period ? plus / period : 0);
    minus += (down > up && down > 0 ? down : 0) - (i > period ? minus / period : 0);
    if (i < period) continue;
    const dx = plus + minus > 0 ? (100 * Math.abs(plus - minus)) / (plus + minus) : 0;
    const n = i - period + 1;
    out = n <= period ? out + dx / period : (out * (period - 1) + dx) / period;
  }
  return out;
}

export function bandPosition(closes: number[], period = 20, width = 2): number | null {
  if (closes.length < period) return null;
  const window = closes.slice(-period);
  const mean = window.reduce((a, b) => a + b, 0) / period;
  const sd = Math.sqrt(window.reduce((a, b) => a + (b - mean) ** 2, 0) / period);
  return sd === 0 ? 50 : ((closes.at(-1)! - (mean - width * sd)) / (2 * width * sd)) * 100;
}

/** Uses finished candles only: the newest one is still filling up. */
export function relativeVolume(candles: Candle[], period = 20): number | null {
  const done = candles.slice(0, -1);
  if (done.length <= period) return null;
  const average = done.slice(-period - 1, -1).reduce((a, c) => a + c.volume, 0) / period;
  return average > 0 ? done.at(-1)!.volume / average : null;
}

export function depth(candles: Candle[]): Depth {
  const strength = adx(candles);
  return {
    adx14: strength,
    bandPosition: bandPosition(candles.map((c) => c.close)),
    relativeVolume: relativeVolume(candles),
    regime: strength === null ? 'unclear' : strength >= 25 ? 'trending' : strength < 20 ? 'ranging' : 'unclear',
  };
}
