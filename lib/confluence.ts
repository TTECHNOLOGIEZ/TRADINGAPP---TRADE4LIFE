import type { Snapshot } from './indicators';
import type { Timeframe } from './markets';

export type Frame = { tf: Timeframe; trend: Snapshot['trend']; rsi14: number | null; macdHist: number | null; score: number };
export type Confluence = { label: 'aligned up' | 'aligned down' | 'mixed'; score: number; max: number };

/** Trend, momentum and RSI each vote -1, 0 or +1. */
export function toFrame(tf: Timeframe, s: Snapshot): Frame {
  const trend = s.trend === 'up' ? 1 : s.trend === 'down' ? -1 : 0;
  const macd = Math.sign(s.macdHist ?? 0);
  const rsi = s.rsi14 === null ? 0 : s.rsi14 > 55 ? 1 : s.rsi14 < 45 ? -1 : 0;
  return { tf, trend: s.trend, rsi14: s.rsi14, macdHist: s.macdHist, score: trend + macd + rsi };
}

/** Aligned only when two or more timeframes exist and every one both trends and votes the same way. */
export function confluence(frames: Frame[]): Confluence {
  const score = frames.reduce((a, f) => a + f.score, 0);
  const all = (trend: Snapshot['trend'], sign: number) => frames.length > 1 && frames.every((f) => f.trend === trend && f.score * sign > 0);
  return { label: all('up', 1) ? 'aligned up' : all('down', -1) ? 'aligned down' : 'mixed', score, max: frames.length * 3 };
}
