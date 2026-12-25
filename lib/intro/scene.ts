// Draws First Light on a 2D canvas with its own small 3D projection, so no 3D library is shipped.
import type { Candle } from '../indicators';
import { PHASE, ease, mix, progress } from './timeline';

export type Box = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };
export type Scene = {
  width: number;
  height: number;
  candles: Candle[];
  /** False when the shape is abstract: it then never settles into the real chart. */
  real: boolean;
  chart: Box | null;
  /** Pixels of the large wordmark, which candle fragments fly into. */
  targets: Point[];
};

const BRASS = '#d0a752';
const UP = '#4fc3a1';
const DOWN = '#ef7d68';
export const SHOWN = 120;

/** A shape for when there is no data. No numbers are ever drawn from it. */
export function abstractCandles(n = SHOWN): Candle[] {
  const wave = (i: number) => Math.sin(i / 11) * 6 + Math.sin(i / 4.3) * 2 + i / 14;
  return Array.from({ length: n }, (_, i) => {
    const [open, close] = [wave(i), wave(i + 1)];
    return { time: i, open, close, high: Math.max(open, close) + 1.2, low: Math.min(open, close) - 1.2, volume: 1 };
  });
}

function scale(candles: Candle[]) {
  const low = Math.min(...candles.map((c) => c.low));
  const high = Math.max(...candles.map((c) => c.high));
  return (v: number) => (high === low ? 0.5 : (v - low) / (high - low));
}

/** World coordinates to the screen, seen by a camera that turns and tilts. */
function project(s: Scene, x: number, y: number, z: number, yaw: number, pitch: number, pan: number, zoom: number) {
  const cx = x - pan;
  const rx = cx * Math.cos(yaw) - z * Math.sin(yaw);
  const rz = cx * Math.sin(yaw) + z * Math.cos(yaw);
  const ry = y * Math.cos(pitch) - rz * Math.sin(pitch);
  const depth = y * Math.sin(pitch) + rz * Math.cos(pitch);
  const k = 3 / (3 + depth);
  const unit = s.width * 0.44 * zoom;
  return { x: s.width / 2 + rx * unit * k, y: s.height / 2 - ry * unit * k, k, depth };
}

/** Where candle i sits in the real chart underneath (price axis on the right, time axis below). */
function slot(chart: Box, i: number, n: number, value: number) {
  const plot = { width: chart.width - 68, height: chart.height - 28 };
  return { x: chart.x + ((i + 0.5) / (n + 4)) * plot.width, y: chart.y + plot.height * (0.9 - value * 0.8) };
}

function quad(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fill();
}

export function drawScene(ctx: CanvasRenderingContext2D, t: number, s: Scene) {
  ctx.clearRect(0, 0, s.width, s.height);
  const n = s.candles.length;
  const to01 = scale(s.candles);
  const tall = Math.min(1.2, (s.height / s.width) * 0.9);
  const worldY = (v: number) => (to01(v) - 0.5) * tall;
  const worldX = (i: number) => (i / (n - 1) - 0.5) * 2;

  const rise = progress(t, PHASE.rise);
  const converge = ease(progress(t, PHASE.converge));
  const land = ease(progress(t, PHASE.land));
  const turn = ease(rise) * (1 - converge);
  // The camera swings to one side and moves in among the candles, then returns head on.
  const [yaw, pitch, pan, zoom] = [turn * 0.62, turn * 0.24, turn * 0.22, 1 + turn * 0.6];
  const see = (x: number, y: number, z: number) => project(s, x, y, z, yaw, pitch, pan, zoom);

  // The point of light, then the line it draws.
  const drawn = ease(progress(t, PHASE.line));
  const lineFade = 1 - progress(t, [1000, 1300]);
  if (lineFade > 0) {
    const upto = drawn * (n - 1);
    let head = see(worldX(0), worldY(s.candles[0].close), 0);
    ctx.save();
    ctx.globalAlpha = lineFade;
    ctx.strokeStyle = BRASS;
    ctx.lineWidth = 2;
    ctx.shadowColor = BRASS;
    ctx.shadowBlur = 14;
    if (t >= PHASE.line[0]) {
      ctx.beginPath();
      ctx.moveTo(head.x, head.y);
      for (let i = 1; i <= Math.ceil(upto); i++) {
        const at = Math.min(i, upto);
        const a = s.candles[i - 1].close;
        const value = mix(a, s.candles[i].close, at - (i - 1));
        head = see(worldX(at), worldY(value), 0);
        ctx.lineTo(head.x, head.y);
      }
      ctx.stroke();
    } else {
      // Before the line starts, the light waits where it will begin.
      ctx.globalAlpha = progress(t, [0, 250]);
    }
    ctx.fillStyle = '#fff3d4';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(head.x, head.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  if (t < PHASE.rise[0]) return;

  // Candles rise in a wave and are painted far to near.
  const items = s.candles.map((c, i) => {
    const wave = ease(Math.min(1, Math.max(0, rise * 1.8 - (i / n) * 0.8)));
    const z = Math.sin(i / 9) * 0.08 * turn;
    return { c, i, wave, z, depth: see(worldX(i), 0, z).depth };
  });
  items.sort((a, b) => b.depth - a.depth);

  const settle = s.real && s.chart ? land : 0;
  const half = (1 / n) * 0.72;
  for (const { c, i, wave, z } of items) {
    if (wave <= 0) continue;
    const color = c.close >= c.open ? UP : DOWN;
    const base = worldY(c.close);
    const grow = (v: number) => base + (worldY(v) - base) * wave;
    const [top, bottom] = [grow(Math.max(c.open, c.close)), grow(Math.min(c.open, c.close))];
    const x = worldX(i);
    // While converging the solid candle gives way to its fragments, then returns to take its chart place.
    const solid = settle > 0 ? settle : 1 - converge;
    const alpha = (s.real || !s.chart ? solid : 1 - converge) * (1 - progress(t, [2320, 2400]));
    if (alpha <= 0) continue;
    ctx.globalAlpha = alpha;

    if (settle > 0) {
      const hi = slot(s.chart!, i, n, to01(c.high));
      const lo = slot(s.chart!, i, n, to01(c.low));
      const open = slot(s.chart!, i, n, to01(c.open));
      const close = slot(s.chart!, i, n, to01(c.close));
      const width = Math.max(1, ((s.chart!.width - 68) / (n + 4)) * 0.65);
      ctx.fillStyle = color;
      ctx.fillRect(hi.x - 0.5, hi.y, 1, lo.y - hi.y);
      ctx.fillRect(open.x - width / 2, Math.min(open.y, close.y), width, Math.max(1, Math.abs(close.y - open.y)));
      continue;
    }

    const wickTop = see(x, grow(c.high), z);
    const wickBottom = see(x, grow(c.low), z);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(wickTop.x, wickTop.y);
    ctx.lineTo(wickBottom.x, wickBottom.y);
    ctx.stroke();

    const d = half * (1 + turn * 2.2);
    const front = [see(x - half, top, z - d), see(x + half, top, z - d), see(x + half, bottom, z - d), see(x - half, bottom, z - d)];
    const back = [see(x - half, top, z + d), see(x + half, top, z + d), see(x + half, bottom, z + d), see(x - half, bottom, z + d)];
    ctx.fillStyle = color;
    quad(ctx, front);
    // Shaded side and lit top give each candle its volume.
    ctx.globalAlpha = alpha * 0.45;
    quad(ctx, [front[1], back[1], back[2], front[2]]);
    ctx.globalAlpha = alpha * 0.8;
    quad(ctx, [front[0], back[0], back[1], front[1]]);
  }

  // Fragments leave the candles and assemble the wordmark.
  if (converge > 0 && s.targets.length) {
    const fade = (1 - progress(t, [1960, 2120])) * Math.min(1, converge * 4);
    if (fade > 0) {
      ctx.globalAlpha = fade;
      for (let k = 0; k < s.targets.length; k++) {
        const i = k % n;
        const c = s.candles[i];
        const from = see(worldX(i), worldY(mix(c.low, c.high, ((k * 7) % 11) / 10)), 0);
        const local = ease(Math.min(1, Math.max(0, converge * 1.35 - ((k * 13) % 17) / 48)));
        const to = s.targets[k];
        ctx.fillStyle = local > 0.85 ? '#f0eadb' : c.close >= c.open ? UP : DOWN;
        ctx.fillRect(mix(from.x, to.x, local) - 1, mix(from.y, to.y, local) - 2, 2, 4);
      }
    }
  }
  ctx.globalAlpha = 1;
}
