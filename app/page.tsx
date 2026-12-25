'use client';
import Link from 'next/link';
import HeroChart from '@/components/HeroChart';
import News from '@/components/News';
import { formatPrice } from '@/lib/indicators';
import { MARKETS } from '@/lib/markets';
import { useApi } from '@/lib/useApi';
import { liveChange, useLive } from '@/lib/useLive';
import type { QuoteResult } from '@/lib/quotes';

const STREAMED = MARKETS.filter((m) => m.kind === 'crypto').map((m) => m.symbol);
const URL_QUOTES = `/api/quotes?symbols=${MARKETS.map((m) => m.symbol).join(',')}`;

function Watchlist() {
  const { ticks, status } = useLive(STREAMED);
  const { data, error, loading, stale } = useApi<{ quotes: Record<string, QuoteResult> }>(URL_QUOTES, status === 'live' ? 60000 : 15000);
  return (
    <section className="panel">
      <h2>Watchlist</h2>
      <table className="watch">
        <thead>
          <tr><th scope="col">Market</th><th scope="col" className="num">Price</th><th scope="col" className="num">Day</th></tr>
        </thead>
        <tbody>
          {MARKETS.map((m) => {
            const q = data?.quotes[m.symbol];
            const tick = ticks[m.symbol];
            const ok = q && 'price' in q ? q : null;
            const change = ok ? (tick ? liveChange(tick.price, ok) : ok.changePct) : 0;
            return (
              <tr key={m.symbol}>
                <th scope="row">
                  <Link href={`/market/${m.symbol}`}>
                    <strong>{m.symbol}</strong>
                    <span>{m.name}{q?.chartOnly ? ' · chart only' : ''}</span>
                  </Link>
                </th>
                {ok ? (
                  <>
                    <td className="num" title={tick ? 'Live, Coinbase Exchange' : `${ok.source}, ${new Date(ok.time * 1000).toLocaleString('en-GB')}`}>
                      {formatPrice(tick?.price ?? ok.price)}
                    </td>
                    <td className={`num ${change >= 0 ? 'up' : 'down'}`}>
                      <span aria-hidden="true">{change >= 0 ? '▲' : '▼'}</span>
                      <span className="sr">{change >= 0 ? 'up' : 'down'}</span> {Math.abs(change).toFixed(2)}%
                    </td>
                  </>
                ) : (
                  <td className="muted" colSpan={2} title={q && 'error' in q ? q.error : error}>
                    {loading ? '…' : q?.chartOnly ? 'Chart only' : 'Unavailable'}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="note" role="status">
        {status === 'live' ? 'Crypto streams live from Coinbase Exchange.' : 'Prices are polled; the live stream is not connected.'}
        {' '}Hover a price for its source and time.
        {stale || (error && !data) ? ` ${error}${stale ? ' Showing the last prices received.' : ''}` : ''}
      </p>
    </section>
  );
}

function Macro() {
  const { data, error } = useApi<{ items: { label: string; value: number; date: string }[] }>('/api/macro');
  if (error) return <p className="note">{error}</p>;
  if (!data) return <p className="note">Loading economic figures…</p>;
  return (
    <>
      <dl className="stats">
        {data.items.map((m) => (
          <div key={m.label}>
            <dt>{m.label}</dt>
            <dd>{m.value.toFixed(2)}%</dd>
            <dd className="note">as of {m.date}</dd>
          </div>
        ))}
      </dl>
      <p className="note">This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.</p>
    </>
  );
}

export default function Desk() {
  return (
    <>
      <section className="hero">
        <h1>Read the market. Keep score.</h1>
        <p>Live charts and figures, with every level calculated from the data. Practise the decision before you risk anything on it.</p>
        <div className="actions">
          <Link className="button" href="/chart-lab">Analyse a screenshot</Link>
          <Link className="button ghost" href="/market/BTC-USD">Open a chart</Link>
        </div>
      </section>
      <HeroChart />
      <div className="grid">
        <Watchlist />
        <div className="stack">
          <section className="panel">
            <h2>Economy</h2>
            <Macro />
          </section>
          <News />
        </div>
      </div>
    </>
  );
}
