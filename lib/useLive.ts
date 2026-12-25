'use client';
import { useEffect, useState } from 'react';
import { createFeed, type LiveStatus, type Tick } from './live';

/** Live crypto prices. Ticks are returned only while the stream is healthy. */
export function useLive(symbols: string[]) {
  const key = symbols.join(',');
  const [ticks, setTicks] = useState<Record<string, Tick>>({});
  const [status, setStatus] = useState<LiveStatus>('connecting');

  useEffect(() => {
    if (!key) return;
    const feed = createFeed({
      symbols: key.split(','),
      onTick: (symbol, tick) => setTicks((t) => ({ ...t, [symbol]: tick })),
      onStatus: (next) => {
        setStatus(next);
        // Old ticks must not be shown as live after a gap.
        if (next !== 'live') setTicks({});
      },
    });
    const sync = () => (document.hidden ? feed.pause() : feed.start());
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      feed.stop();
    };
  }, [key]);

  return { ticks, status };
}

/** Day change for a live price, measured from the same previous close as the polled quote. */
export function liveChange(live: number, quote: { price: number; changePct: number }) {
  const previous = quote.price / (1 + quote.changePct / 100);
  return ((live - previous) / previous) * 100;
}
