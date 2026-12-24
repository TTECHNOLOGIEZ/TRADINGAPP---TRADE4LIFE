export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };

/** Exponential moving average; null until `period` values exist. Seeded with a simple average. */
export function ema(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = values.map(() => null);
  if (values.length < period) return out;
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) out[i] = prev = values[i] * k + prev * (1 - k);
  return out;
}

/** Wilder's RSI of the latest value. */
export function rsi(values: number[], period = 14): number | null {
  if (values.length <= period) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    const up = Math.max(d, 0);
    const down = Math.max(-d, 0);
    if (i <= period) {
      gain += up / period;
      loss += down / period;
    } else {
      gain = (gain * (period - 1) + up) / period;
      loss = (loss * (period - 1) + down) / period;
    }
  }
  if (loss === 0) return gain === 0 ? 50 : 100;
  return 100 - 100 / (1 + gain / loss);
}

/** Wilder's average true range of the latest candle. */
export function atr(candles: Candle[], period = 14): number | null {
  if (candles.length <= period) return null;
  let value = 0;
  for (let i = 1; i < candles.length; i++) {
    const { high, low } = candles[i];
    const prev = candles[i - 1].close;
    const tr = Math.max(high - low, Math.abs(high - prev), Math.abs(low - prev));
    value = i <= period ? value + tr / period : (value * (period - 1) + tr) / period;
  }
  return value;
}

export function macdHistogram(values: number[]): number | null {
  const fast = ema(values, 12);
  const slow = ema(values, 26);
  const line = values.map((_, i) => (slow[i] === null ? null : fast[i]! - slow[i]!)).filter((v): v is number => v !== null);
  const signal = ema(line, 9).at(-1);
  return signal == null ? null : line.at(-1)! - signal;
}

/** Nearest swing lows below and swing highs above the last close (max two each). */
export function swingLevels(candles: Candle[], wing = 3): { support: number[]; resistance: number[] } {
  const last = candles.at(-1)?.close ?? 0;
  const lows: number[] = [];
  const highs: number[] = [];
  for (let i = wing; i < candles.length - wing; i++) {
    const window = candles.slice(i - wing, i + wing + 1);
    if (candles[i].low === Math.min(...window.map((c) => c.low))) lows.push(candles[i].low);
    if (candles[i].high === Math.max(...window.map((c) => c.high))) highs.push(candles[i].high);
  }
  return {
    support: [...new Set(lows.filter((v) => v < last))].sort((a, b) => b - a).slice(0, 2),
    resistance: [...new Set(highs.filter((v) => v > last))].sort((a, b) => a - b).slice(0, 2),
  };
}

export type Snapshot = {
  last: number;
  changePct: number;
  ema20: number | null;
  ema50: number | null;
  rsi14: number | null;
  macdHist: number | null;
  atr14: number | null;
  support: number[];
  resistance: number[];
  trend: 'up' | 'down' | 'sideways';
};

export function snapshot(candles: Candle[]): Snapshot | null {
  if (candles.length < 2) return null;
  const closes = candles.map((c) => c.close);
  const last = closes.at(-1)!;
  const ema20 = ema(closes, 20).at(-1) ?? null;
  const ema50 = ema(closes, 50).at(-1) ?? null;
  let trend: Snapshot['trend'] = 'sideways';
  if (ema20 !== null && ema50 !== null) {
    if (last > ema20 && ema20 > ema50) trend = 'up';
    else if (last < ema20 && ema20 < ema50) trend = 'down';
  }
  return {
    last,
    changePct: ((last - closes.at(-2)!) / closes.at(-2)!) * 100,
    ema20,
    ema50,
    rsi14: rsi(closes),
    macdHist: macdHistogram(closes),
    atr14: atr(candles),
    ...swingLevels(candles),
    trend,
  };
}

export function formatPrice(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const digits = Math.abs(v) >= 1000 ? 2 : Math.abs(v) >= 1 ? (Math.abs(v) < 10 ? 4 : 2) : 6;
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: digits });
}
