'use client';
import { useApi } from '@/lib/useApi';

type Item = { headline: string; url: string; source: string; time: number };

export default function News({ symbol }: { symbol?: string }) {
  const { data, error, loading } = useApi<{ items: Item[] }>(`/api/news${symbol ? `?symbol=${symbol}` : ''}`, 300000);
  return (
    <section className="panel">
      <h2>News</h2>
      {loading && <p className="note">Loading headlines…</p>}
      {error && <p className="note">{error}</p>}
      {data?.items.length === 0 && <p className="note">No recent headlines.</p>}
      <ul className="news">
        {data?.items.map((n) => (
          <li key={n.url}>
            <a href={n.url} target="_blank" rel="noreferrer">{n.headline}</a>
            <span>
              {n.source} · {new Date(n.time * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
