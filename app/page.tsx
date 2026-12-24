'use client';
import Link from 'next/link';
import News from '@/components/News';
import { formatPrice } from '@/lib/indicators';
import { MARKETS, type Market } from '@/lib/markets';
import { useApi } from '@/lib/useApi';
import type { Quote } from '@/lib/data';

function Row({ market }: { market: Market }) {
  const { data, error, code, loading } = useApi<Quote>(`/api/quote?symbol=${market.symbol}`, 60000);
  return (
    <tr>
      <th scope="row">
        <Link href={`/market/${market.symbol}`}>
          <strong>{market.symbol}</strong>
          <span>{market.name}</span>
        </Link>
      </th>
      {data ? (
        <>
          <td className="num">{formatPrice(data.price)}</td>
          <td className={`num ${data.changePct >= 0 ? 'up' : 'down'}`}>
            {data.changePct >= 0 ? '▲' : '▼'} {Math.abs(data.changePct).toFixed(2)}%
          </td>
        </>
      ) : (
        <td className="muted" colSpan={2} title={error}>
          {loading ? '…' : code === 'needs-key' ? 'Chart only' : 'Unavailable'}
        </td>
      )}
    </tr>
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
      <div className="grid">
        <section className="panel">
          <h2>Watchlist</h2>
          <table className="watch">
            <thead>
              <tr><th scope="col">Market</th><th scope="col" className="num">Price</th><th scope="col" className="num">Day</th></tr>
            </thead>
            <tbody>
              {MARKETS.map((m) => <Row key={m.symbol} market={m} />)}
            </tbody>
          </table>
        </section>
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
