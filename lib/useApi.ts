'use client';
import { useEffect, useState } from 'react';

type State<T> = { data?: T; error?: string; code?: string; loading: boolean; stale?: boolean };

export function useApi<T>(url: string | null, refreshMs = 0): State<T> {
  const [state, setState] = useState<State<T> & { url?: string | null }>({ loading: true });

  useEffect(() => {
    if (!url) return;
    let live = true;
    let loaded = false;
    // A failed refresh keeps the last good data, marked stale, rather than blanking the panel.
    const fail = (error: string, code?: string) =>
      setState((old) => (old.url === url && old.data ? { ...old, error, code, stale: true } : { error, code, loading: false, url }));
    const load = async () => {
      try {
        const res = await fetch(url);
        const body = await res.json();
        if (!live) return;
        if (res.ok) {
          loaded = true;
          setState({ data: body, loading: false, url });
        } else fail(body.error, body.code);
      } catch {
        if (live) fail('Could not reach the server.');
      }
    };
    load();
    const timer = refreshMs ? setInterval(() => document.hidden || load(), refreshMs) : undefined;
    // Catch up as soon as a hidden tab is shown again.
    const wake = () => !document.hidden && (refreshMs || !loaded) && load();
    document.addEventListener('visibilitychange', wake);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [url, refreshMs]);

  // Never show one market's data under another market's heading.
  return state.url === url ? state : { loading: true };
}
