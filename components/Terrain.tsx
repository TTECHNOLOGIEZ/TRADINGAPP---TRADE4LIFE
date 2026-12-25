'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatPrice, type Candle } from '@/lib/indicators';
import { drawTerrain, nearest, ridges, type View } from '@/lib/terrain';

export default function Terrain({ candles, height }: { candles: Candle[]; height: number }) {
  const shown = useMemo(() => candles.slice(-120), [candles]);
  const rows = useMemo(() => ridges(shown), [shown]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const aim = useRef({ x: 0, y: 0, hover: null as number | null });
  const view = useRef<View>({ width: 0, height, yaw: -0.14, pitch: 0.34, hover: null });

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let visible = true;
    let last = 0;
    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      view.current.width = el.clientWidth;
      el.width = el.clientWidth * dpr;
      el.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint(performance.now());
    };
    const paint = (now: number) => {
      const v = view.current;
      if (!still) {
        const yaw = -0.14 + Math.sin(now / 4200) * 0.05 + aim.current.x * 0.22;
        const pitch = 0.34 + aim.current.y * 0.1;
        v.yaw += (yaw - v.yaw) * 0.08;
        v.pitch += (pitch - v.pitch) * 0.08;
      }
      v.hover = aim.current.hover;
      drawTerrain(ctx, v, shown, rows);
    };
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (now - last < 32) return;
      last = now;
      paint(now);
    };
    const run = () => {
      cancelAnimationFrame(frame);
      if (!still && visible && !document.hidden) frame = requestAnimationFrame(loop);
    };
    const resize = new ResizeObserver(size);
    resize.observe(el);
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      run();
    });
    seen.observe(el);
    const redraw = () => still && paint(0);
    el.addEventListener('t4l:redraw', redraw);
    document.addEventListener('visibilitychange', run);
    size();
    run();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      el.removeEventListener('t4l:redraw', redraw);
      document.removeEventListener('visibilitychange', run);
    };
  }, [shown, rows, height]);

  const point = (i: number | null) => {
    aim.current.hover = i;
    setHover(i);
    canvas.current?.dispatchEvent(new Event('t4l:redraw'));
  };
  const candle = shown[hover ?? shown.length - 1];
  const first = shown[0];

  return (
    <div className="terrain">
      <canvas
        ref={canvas}
        style={{ height }}
        tabIndex={0}
        role="img"
        aria-label={`Price terrain. Latest close ${shown.at(-1)?.close}, from ${first?.close} over ${shown.length} candles. Use left and right arrows to read candles.`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          aim.current.x = (e.clientX - box.left) / box.width - 0.5;
          aim.current.y = (e.clientY - box.top) / box.height - 0.5;
          point(nearest(view.current, shown.length, e.clientX - box.left, rows[0]));
        }}
        onPointerLeave={() => {
          aim.current.x = aim.current.y = 0;
          point(null);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          const next = (hover ?? shown.length - 1) + (e.key === 'ArrowLeft' ? -1 : 1);
          point(Math.min(shown.length - 1, Math.max(0, next)));
        }}
      />
      {candle && (
        <p className="readout" aria-live={hover === null ? 'off' : 'polite'}>
          <strong>{formatPrice(candle.close)}</strong>
          <span>{new Date(candle.time * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
        </p>
      )}
    </div>
  );
}
