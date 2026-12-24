'use client';
import Link from 'next/link';
import News from '@/components/News';
import { MoodPanel, Movers } from '@/components/Pulse';
import Watchlist from '@/components/Watchlist';
import { useApi } from '@/lib/useApi';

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
      <div className="lead">
        <section className="hero">
          <h1>Read the market. Keep score.</h1>
          <p>Live prices, levels calculated from the data, and AI reads that are graded against what happens next. Practise the decision before you risk anything on it.</p>
          <div className="actions">
            <Link className="button" href="/chart-lab">Analyse a screenshot</Link>
            <Link className="button ghost" href="/market/BTC-USD">Open a chart</Link>
          </div>
        </section>
        <MoodPanel />
      </div>
      <div className="grid">
        <div className="stack">
          <Watchlist />
          <Movers />
        </div>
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
