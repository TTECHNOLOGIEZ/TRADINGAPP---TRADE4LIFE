import { describe, expect, it } from 'vitest';
import { abstractCandles, drawScene } from '@/lib/intro/scene';
import { BOOT_SCRIPT, DURATION, PHASE, SKIP_EVENTS, introMode, listenForSkip, renderer } from '@/lib/intro/timeline';

const fresh = { seen: false, skipped: false, reducedMotion: false, sinceLoad: 500 };

describe('First Light rules', () => {
  it('lasts 2.4 seconds with no gaps between phases', () => {
    const phases = Object.values(PHASE);
    expect(phases[0][0]).toBe(0);
    for (let i = 1; i < phases.length; i++) expect(phases[i][0]).toBe(phases[i - 1][1]);
    expect(phases[phases.length - 1][1]).toBe(DURATION);
  });

  it('plays once, unless replayed', () => {
    expect(introMode(fresh)).toBe('full');
    expect(introMode({ ...fresh, seen: true })).toBe('none');
    expect(introMode({ ...fresh, skipped: true })).toBe('none');
    expect(introMode({ ...fresh, sinceLoad: 5000 })).toBe('none');
    expect(introMode({ ...fresh, seen: true, replay: true })).toBe('full');
  });

  it('only fades when motion is reduced, replay included', () => {
    expect(introMode({ ...fresh, reducedMotion: true })).toBe('fade');
    expect(introMode({ ...fresh, reducedMotion: true, replay: true })).toBe('fade');
  });

  it('uses SVG without canvas or on a weak device', () => {
    expect(renderer({ canvas: true, cores: 8, memory: 8 })).toBe('canvas');
    expect(renderer({ canvas: false })).toBe('svg');
    expect(renderer({ canvas: true, cores: 2 })).toBe('svg');
    expect(renderer({ canvas: true, saveData: true })).toBe('svg');
  });

  it('skips on every listed input, and stops listening', () => {
    const target = new EventTarget();
    let skips = 0;
    const off = listenForSkip(target, () => skips++);
    SKIP_EVENTS.forEach((e) => target.dispatchEvent(new Event(e)));
    off();
    target.dispatchEvent(new Event('keydown'));
    expect(skips).toBe(SKIP_EVENTS.length);
  });

  it('has a boot script that parses', () => {
    expect(() => new Function(BOOT_SCRIPT)).not.toThrow();
  });

  it('draws every moment without non-finite coordinates', () => {
    const bad: unknown[] = [];
    const check = (...args: unknown[]) => args.forEach((a) => typeof a === 'number' && !Number.isFinite(a) && bad.push(a));
    const ctx = new Proxy({} as any, { get: (o, k) => (k in o ? o[k] : check), set: (o, k, v) => ((o[k] = v), true) });
    const scene = { width: 390, height: 844, candles: abstractCandles(), real: true, chart: { x: 20, y: 200, width: 350, height: 340 }, targets: [{ x: 1, y: 1 }] };
    for (let t = 0; t <= DURATION; t += 50) drawScene(ctx, t, scene);
    expect(bad).toEqual([]);
  });
});
