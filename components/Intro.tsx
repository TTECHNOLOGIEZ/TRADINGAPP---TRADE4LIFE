'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Candle } from '@/lib/indicators';
import { SHOWN, abstractCandles, drawScene, type Scene } from '@/lib/intro/scene';
import { DURATION, PHASE, SEEN_KEY, ease, introMode, listenForSkip, mix, progress, renderer, type Mode } from '@/lib/intro/timeline';

declare global {
  interface Window {
    __t4lSkipped?: boolean;
    __t4lLive?: boolean;
  }
}

export const REPLAY_EVENT = 't4l:intro';

function reveal() {
  delete document.documentElement.dataset.intro;
  window.__t4lLive = false;
  try {
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Storage is blocked: the intro may play again next time.
  }
}

/** Reads the pixels of the large wordmark so fragments can fly into its letters. */
function sampleWordmark(mark: HTMLElement) {
  const box = mark.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(box.width);
  canvas.height = Math.ceil(box.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !canvas.width || !canvas.height) return [];
  ctx.font = getComputedStyle(mark).font;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText('Trade4Life', canvas.width / 2, canvas.height / 2);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const step = Math.max(3, Math.round(box.width / 130));
  const points: { x: number; y: number }[] = [];
  for (let y = 0; y < canvas.height; y += step)
    for (let x = 0; x < canvas.width; x += step) if (pixels[(y * canvas.width + x) * 4 + 3] > 128) points.push({ x: box.x + x, y: box.y + y });
  return points;
}

/** The real page is already rendered underneath; this only covers it for 2.4 seconds. */
export default function Intro() {
  const [run, setRun] = useState<{ mode: Mode; svg: boolean; id: number } | null>(null);

  const start = useCallback((replay: boolean) => {
    const mode = introMode({
      seen: document.documentElement.dataset.intro !== 'pending',
      skipped: Boolean(window.__t4lSkipped),
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      sinceLoad: performance.now(),
      replay,
    });
    if (mode === 'none') return reveal();
    // On first load the stylesheet has already done the fade; a second overlay would flash.
    if (mode === 'fade' && !replay) return void setTimeout(reveal, 250);
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    const svg =
      renderer({
        canvas: Boolean(document.createElement('canvas').getContext('2d')),
        cores: nav.hardwareConcurrency,
        memory: nav.deviceMemory,
        saveData: nav.connection?.saveData,
      }) === 'svg';
    if (replay) window.scrollTo({ top: 0, behavior: 'instant' });
    window.__t4lLive = true;
    setRun({ mode, svg, id: Date.now() });
  }, []);

  useEffect(() => {
    try {
      start(false);
    } catch {
      reveal();
    }
    const replay = () => start(true);
    window.addEventListener(REPLAY_EVENT, replay);
    return () => window.removeEventListener(REPLAY_EVENT, replay);
  }, [start]);

  const done = useCallback(() => {
    reveal();
    setRun(null);
  }, []);

  return run ? <Stage key={run.id} mode={run.mode} svg={run.svg} done={done} /> : null;
}

function Stage({ mode, svg, done }: { mode: Mode; svg: boolean; done: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const ink = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mark = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The overlay now covers the page itself, so the boot cover can go.
    const html = document.documentElement;
    html.dataset.intro = 'playing';

    let frame = 0;
    let finished = false;
    let unlisten = () => {};
    const finish = () => {
      if (finished) return;
      finished = true;
      done();
    };
    // Skip listeners wait one tick, so the click or scroll that asked for a replay does not skip it.
    const arm = setTimeout(() => (unlisten = listenForSkip(window, finish)), 80);
    const hidden = () => document.hidden && finish();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('resize', finish);
    const length = mode === 'fade' ? 200 : svg ? 1400 : DURATION;
    const failsafe = setTimeout(finish, length + 1200);
    const stop = () => {
      cancelAnimationFrame(frame);
      clearTimeout(arm);
      clearTimeout(failsafe);
      unlisten();
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('resize', finish);
    };

    if (mode === 'fade' || svg) {
      const end = setTimeout(finish, length);
      return () => {
        clearTimeout(end);
        stop();
      };
    }

    let candles: Candle[] | null = null;
    const abort = new AbortController();
    fetch('/api/candles?symbol=BTC-USD&tf=1h', { signal: abort.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => body?.candles?.length >= 30 && (candles = body.candles.slice(-SHOWN)))
      .catch(() => {});

    try {
      const el = canvas.current!;
      const ctx = el.getContext('2d')!;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const [width, height] = [window.innerWidth, window.innerHeight];
      el.width = width * dpr;
      el.height = height * dpr;
      ctx.scale(dpr, dpr);

      const big = mark.current!;
      const targets = sampleWordmark(big);
      const from = big.getBoundingClientRect();
      const brand = document.querySelector('.nav .brand')?.getBoundingClientRect();
      const chart = document.querySelector('[data-intro-chart]')?.getBoundingClientRect() ?? null;
      let scene: Scene | null = null;
      let begun = 0;
      let slow = 0;
      let last = 0;

      const draw = (now: number) => {
        try {
          begun ||= now;
          const t = now - begun;
          if (t >= DURATION) return finish();
          // Three very late frames in a row mean the device cannot keep up.
          slow = last && now - last > 80 ? slow + 1 : 0;
          last = now;
          if (slow >= 3) return finish();
          // The data is chosen once, when the line begins; late data never swaps the shape.
          if (t >= PHASE.line[0]) scene ??= { width, height, chart, targets, real: Boolean(candles), candles: candles ?? abstractCandles() };
          drawScene(ctx, t, scene ?? { width, height, chart, targets, real: false, candles: abstractCandles() });

          const fly = ease(progress(t, PHASE.land));
          ink.current!.style.opacity = String(1 - fly);
          big.style.opacity = String(progress(t, [1900, 2050]));
          big.style.setProperty('--flash', String(Math.max(0, 1 - Math.abs(t - 2040) / 110)));
          if (brand) {
            const scale = mix(1, brand.width / from.width, fly);
            const dx = (brand.x + brand.width / 2 - (from.x + from.width / 2)) * fly;
            const dy = (brand.y + brand.height / 2 - (from.y + from.height / 2)) * fly;
            big.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
          } else if (fly > 0) big.style.opacity = String(1 - fly);
          frame = requestAnimationFrame(draw);
        } catch {
          finish();
        }
      };
      // Wait for the serif so the letters do not change shape half way; never wait long.
      Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 150))]).then(() => {
        if (finished) return;
        targets.splice(0, targets.length, ...sampleWordmark(big));
        frame = requestAnimationFrame(draw);
      });
    } catch {
      finish();
    }
    return () => {
      abort.abort();
      stop();
    };
  }, [mode, svg, done]);

  return (
    <div ref={root} className={`intro ${mode === 'fade' ? 'intro-fade' : svg ? 'intro-svg' : ''}`} aria-hidden="true">
      <div ref={ink} className="intro-ink" />
      {mode === 'full' && !svg && <canvas ref={canvas} />}
      {mode === 'full' && svg && (
        <svg viewBox="0 0 400 120" preserveAspectRatio="xMidYMid meet">
          <path pathLength="1" d="M10 90 L60 74 L100 82 L150 52 L190 64 L240 36 L290 48 L340 20 L390 28" />
        </svg>
      )}
      {mode === 'full' && (
        <div ref={mark} className="intro-mark">
          Trade<em>4</em>Life
        </div>
      )}
      {mode === 'full' && <span className="intro-skip">Tap or press any key to skip</span>}
    </div>
  );
}
