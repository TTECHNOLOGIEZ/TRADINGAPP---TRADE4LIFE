/** First Light: the timing and rules, kept free of the DOM so they can be tested. */
export const DURATION = 2400;
export const PHASE = {
  point: [0, 400],
  line: [400, 1000],
  rise: [1000, 1600],
  converge: [1600, 2100],
  land: [2100, 2400],
} as const;

export const SEEN_KEY = 't4l.intro';
export const SKIP_EVENTS = ['pointerdown', 'touchstart', 'wheel', 'keydown', 'scroll'] as const;

export const progress = (t: number, [from, to]: readonly [number, number]) => Math.min(1, Math.max(0, (t - from) / (to - from)));
export const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
export const mix = (a: number, b: number, p: number) => a + (b - a) * p;

export type Mode = 'full' | 'fade' | 'none';

export function introMode(o: { seen: boolean; skipped: boolean; reducedMotion: boolean; sinceLoad: number; replay?: boolean }): Mode {
  // A slow load has already shown the page, so covering it again would get in the way.
  if (!o.replay && (o.seen || o.skipped || o.sinceLoad > 3500)) return 'none';
  return o.reducedMotion ? 'fade' : 'full';
}

export function renderer(o: { canvas: boolean; cores?: number; memory?: number; saveData?: boolean }): 'canvas' | 'svg' {
  return !o.canvas || o.saveData || (o.cores ?? 8) <= 2 || (o.memory ?? 8) <= 2 ? 'svg' : 'canvas';
}

/** Any tap, key, wheel or scroll ends the intro. Returns a function that removes the listeners. */
export function listenForSkip(target: EventTarget, skip: () => void, events: readonly string[] = SKIP_EVENTS) {
  events.forEach((e) => target.addEventListener(e, skip, { passive: true }));
  return () => events.forEach((e) => target.removeEventListener(e, skip));
}

/**
 * Runs before the page paints. It only marks the document; CSS draws the cover and removes it by
 * itself after four seconds, so a failed script can never trap the visitor.
 */
export const BOOT_SCRIPT = `try{if(!sessionStorage.getItem('${SEEN_KEY}')){var d=document.documentElement;d.dataset.intro='pending';
var s=function(){window.__t4lSkipped=true;delete d.dataset.intro;try{sessionStorage.setItem('${SEEN_KEY}','1')}catch(e){}};
${JSON.stringify(SKIP_EVENTS)}.forEach(function(n){addEventListener(n,function(){if(!window.__t4lLive&&d.dataset.intro)s()},{once:true,passive:true})})}}catch(e){}`;
