// Pure maths for the Trader Tools and journal analytics.
import { netResult, type Trade } from './practice';

export type Session = { city: string; zone: string; open: number; close: number };
// Local exchange-city hours, so daylight saving is handled by the time zone database.
export const SESSIONS: Session[] = [
  { city: 'Sydney', zone: 'Australia/Sydney', open: 7, close: 16 },
  { city: 'Tokyo', zone: 'Asia/Tokyo', open: 9, close: 18 },
  { city: 'London', zone: 'Europe/London', open: 8, close: 17 },
  { city: 'New York', zone: 'America/New_York', open: 8, close: 17 },
];

/** Weekday and hours only; public holidays are not known here. */
export function sessionState(s: Session, now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: s.zone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const hour = Number(parts.hour) + Number(parts.minute) / 60;
  const weekend = parts.weekday === 'Sat' || parts.weekday === 'Sun';
  return { time: `${parts.hour}:${parts.minute}`, open: !weekend && hour >= s.open && hour < s.close };
}

export function journalStats(trades: Trade[]) {
  const closed = [...trades].sort((a, b) => a.openedAt - b.openedAt).map(netResult).filter((r): r is number => r !== null);
  const gains = closed.filter((r) => r > 0);
  const losses = closed.filter((r) => r < 0);
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  let equity = 0;
  let peak = 0;
  let drawdown = 0;
  const curve = [0];
  for (const r of closed) {
    equity += r;
    peak = Math.max(peak, equity);
    drawdown = Math.max(drawdown, peak - equity);
    curve.push(equity);
  }
  return {
    count: closed.length,
    expectancy: closed.length ? sum(closed) / closed.length : null,
    profitFactor: losses.length ? sum(gains) / -sum(losses) : null,
    averageWin: gains.length ? sum(gains) / gains.length : null,
    averageLoss: losses.length ? sum(losses) / losses.length : null,
    maxDrawdown: drawdown,
    curve,
  };
}

/** Pearson correlation of simple returns, using only candle times both markets have. */
export function correlation(a: { time: number; close: number }[], b: { time: number; close: number }[]): number | null {
  const other = new Map(b.map((c) => [c.time, c.close]));
  const shared = a.filter((c) => other.has(c.time));
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 1; i < shared.length; i++) {
    x.push(shared[i].close / shared[i - 1].close - 1);
    y.push(other.get(shared[i].time)! / other.get(shared[i - 1].time)! - 1);
  }
  if (x.length < 10) return null;
  const mean = (v: number[]) => v.reduce((p, q) => p + q, 0) / v.length;
  const mx = mean(x);
  const my = mean(y);
  let top = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < x.length; i++) {
    top += (x[i] - mx) * (y[i] - my);
    dx += (x[i] - mx) ** 2;
    dy += (y[i] - my) ** 2;
  }
  return dx && dy ? top / Math.sqrt(dx * dy) : null;
}

export type Alert = { id: string; symbol: string; above: boolean; level: number; firedAt?: number };
export const crossed = (a: Alert, price: number) => !a.firedAt && (a.above ? price >= a.level : price <= a.level);
