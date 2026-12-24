'use client';
import { useEffect, useState } from 'react';

type State<T> = { data?: T; error?: string; code?: string; loading: boolean };

export function useApi<T>(url: string | null, refreshMs = 0): State<T> {
  const [state, setState] = useState<State<T> & { url?: string | null }>({ loading: true });

  useEffect(() => {
    if (!url) return;
    let live = true;
    const load = async () => {
      try {
        const res = await fetch(url);
        const body = await res.json();
        if (!live) return;
        setState(res.ok ? { data: body, loading: false, url } : { error: body.error, code: body.code, loading: false, url });
      } catch {
        if (live) setState({ error: 'Could not reach the server.', loading: false, url });
      }
    };
    load();
    const timer = refreshMs ? setInterval(load, refreshMs) : undefined;
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [url, refreshMs]);

  // Never show one market's data under another market's heading.
  return state.url === url ? state : { loading: true };
}
