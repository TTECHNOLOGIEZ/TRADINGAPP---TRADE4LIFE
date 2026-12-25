// The "living terrain": the front ridge is the closing price, and every ridge behind it is a longer
// moving average of the same closes. Nothing here is made up.
import { ema, type Candle } from './indicators';

export const RIDGES = 11;

/** Heights from 0 to 1, front ridge first. All ridges share one scale so they can be compared. */
export function ridges(candles: Candle[], count = RIDGES): number[][] {
  const closes = candles.map((c) => c.close);
  const low = Math.min(...closes);
  const span = Math.max(...closes) - low;
  const level = (v: number) => (span === 0 ? 0.5 : (v - low) / span);
  return Array.from({ length: count }, (_, k) => {
    if (k === 0) return closes.map(level);
    const average = ema(closes, 1 + k * 3);
    // Before an average has enough candles it holds its first value.
    const first = average.find((v) => v !== null) ?? closes[0];
    return average.map((v) => level(v ?? first));
  });
}

export type View = { width: number; height: number; yaw: number; pitch: number; hover: number | null };

/** x runs -1..1 across, y 0..1 up, z 0..1 away from the viewer. */
export function place(v: View, x: number, y: number, z: number) {
  const depth = z - 0.5;
  const rx = x * Math.cos(v.yaw) - depth * Math.sin(v.yaw);
  const rz = x * Math.sin(v.yaw) + depth * Math.cos(v.yaw);
  const k = 3 / (3 + rz * 0.9);
  return {
    x: v.width / 2 + rx * v.width * 0.45 * k,
    y: v.height * 0.86 - (y * v.height * 0.48 + (rz + 0.5) * v.height * v.pitch) * k,
    k,
  };
}

export function drawTerrain(ctx: CanvasRenderingContext2D, v: View, candles: Candle[], rows: number[][]) {
  ctx.clearRect(0, 0, v.width, v.height);
  const n = candles.length;
  if (n < 2) return;
  const x = (i: number) => (i / (n - 1)) * 2 - 1;
  const loudest = Math.max(...candles.map((c) => c.volume)) || 1;
  ctx.lineJoin = 'round';

  for (let k = rows.length - 1; k >= 0; k--) {
    const z = k / (rows.length - 1);
    const points = rows[k].map((y, i) => place(v, x(i), y, z));
    const [left, right] = [place(v, -1, -0.12, z), place(v, 1, -0.12, z)];
    const top = Math.min(...points.map((p) => p.y));
    const fill = ctx.createLinearGradient(0, top, 0, left.y);
    fill.addColorStop(0, k === 0 ? 'rgba(208,167,82,0.20)' : 'rgba(22,48,38,0.88)');
    fill.addColorStop(1, 'rgba(10,20,17,0.94)');
    ctx.beginPath();
    ctx.moveTo(left.x, left.y);
    points.forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.lineTo(right.x, right.y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.strokeStyle = `rgba(208,167,82,${k === 0 ? 1 : 0.55 * (1 - z) + 0.08})`;
    ctx.lineWidth = k === 0 ? 2.2 : 1;
    ctx.shadowColor = '#d0a752';
    ctx.shadowBlur = k === 0 ? 14 : 0;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // Volume stands along the front edge, coloured by the candle's direction.
  candles.forEach((c, i) => {
    const h = (c.volume / loudest) * 0.16;
    const [a, b] = [place(v, x(i), -0.12, 0), place(v, x(i), -0.12 + h, 0)];
    ctx.strokeStyle = c.close >= c.open ? 'rgba(79,195,161,0.75)' : 'rgba(239,125,104,0.75)';
    ctx.lineWidth = Math.max(1, (v.width / n) * 0.45);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  });

  const at = v.hover ?? n - 1;
  const tip = place(v, x(at), rows[0][at], 0);
  const foot = place(v, x(at), -0.12, 0);
  ctx.strokeStyle = 'rgba(240,234,219,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(foot.x, foot.y);
  ctx.stroke();
  ctx.fillStyle = '#f0eadb';
  ctx.shadowColor = '#ffd682';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
}

/** Which candle is nearest a horizontal position on screen. */
export function nearest(v: View, n: number, screenX: number, front: number[]) {
  let best = 0;
  for (let i = 1; i < n; i++) {
    const gap = (j: number) => Math.abs(place(v, (j / (n - 1)) * 2 - 1, front[j], 0).x - screenX);
    if (gap(i) < gap(best)) best = i;
  }
  return best;
}
