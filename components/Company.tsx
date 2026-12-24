'use client';
import { formatPrice } from '@/lib/indicators';
import type { Company as Data } from '@/lib/sources';
import { useApi } from '@/lib/useApi';

const pct = (v: number | null) => (v === null ? '—' : `${v.toFixed(1)}%`);
const big = (v: number | null) => (v === null ? '—' : `$${v.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 })}`);

export default function Company({ symbol }: { symbol: string }) {
  const { data, error, loading } = useApi<Data>(`/api/company?symbol=${symbol}`);
  return (
    <section className="panel">
      <h2>{data?.name ?? 'Company'}</h2>
      {loading && <p className="note">Loading company figures…</p>}
      {error && <p className="note">{error}</p>}
      {data && (
        <>
          <dl className="stats">
            <div><dt>Industry</dt><dd>{data.industry ?? '—'}</dd></div>
            <div><dt>Market value</dt><dd>{big(data.marketCapUsd)}</dd></div>
            <div><dt>Price to earnings</dt><dd>{data.pe?.toFixed(1) ?? '—'}</dd></div>
            <div><dt>Net margin</dt><dd>{pct(data.netMarginPct)}</dd></div>
            <div><dt>Revenue growth, yearly</dt><dd>{pct(data.revenueGrowthPct)}</dd></div>
            <div><dt>Beta</dt><dd>{data.beta?.toFixed(2) ?? '—'}</dd></div>
            <div><dt>52-week range</dt><dd>{formatPrice(data.low52)} – {formatPrice(data.high52)}</dd></div>
            <div><dt>Next earnings</dt><dd>{data.nextEarnings ?? '—'}</dd></div>
          </dl>
          {data.filings.length > 0 && (
            <>
              <h3>Recent filings</h3>
              <ul className="news">
                {data.filings.map((f) => (
                  <li key={f.url}><a href={f.url} target="_blank" rel="noreferrer">{f.form}</a><span>{f.date}</span></li>
                ))}
              </ul>
            </>
          )}
          <p className="note">Source: Finnhub. Trailing twelve months where relevant.</p>
        </>
      )}
    </section>
  );
}
