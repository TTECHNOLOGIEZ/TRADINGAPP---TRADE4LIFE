'use client';
import Link from 'next/link';
import { useState } from 'react';
import { usePulse } from '@/components/Pulse';
import { formatPrice } from '@/lib/indicators';
import { MARKETS } from '@/lib/markets';

const SORTS = { volume: 'Most traded', up: 'Rising', down: 'Falling' } as const;

export default function Markets() {
  const { data, error } = usePulse();
  const [sort, setSort] = useState<keyof typeof SORTS>('volume');
  const list = [...(data?.markets ?? [])];
  if (sort !== 'volume') list.sort((a, b) => (sort === 'up' ? b.changePct - a.changePct : a.changePct - b.changePct));

  return (
    <>
      <div className="title">
        <div>
          <h1>Markets</h1>
          <p className="muted">The most traded coins over 24 hours. Stronger colour means a bigger move.</p>
        </div>
        <div className="tabs" role="group" aria-label="Order">
          {(Object.keys(SORTS) as (keyof typeof SORTS)[]).map((s) => (
            <button key={s} aria-pressed={s === sort} onClick={() => setSort(s)}>{SORTS[s]}</button>
          ))}
        </div>
      </div>
      {error && <p className="alert">{error}</p>}
      {!data && !error && <div className="panel skeleton">Loading markets…</div>}
      <ul className="heat">
        {list.map((m) => (
          <li key={m.symbol}>
            <Link
              href={`/market/${m.symbol}`}
              style={{ background: `color-mix(in srgb, var(--${m.changePct >= 0 ? 'up' : 'down'}) ${Math.round(6 + Math.min(Math.abs(m.changePct), 10) * 3)}%, var(--panel))` }}
            >
              <strong>{m.symbol.replace('-USD', '')}</strong>
              <span>{m.changePct >= 0 ? '▲' : '▼'} {Math.abs(m.changePct).toFixed(2)}%</span>
              <small>{formatPrice(m.price)}</small>
            </Link>
          </li>
        ))}
      </ul>
      <section className="panel shortcuts">
        <h2>Stocks and currencies</h2>
        <div className="actions">
          {MARKETS.filter((m) => m.kind !== 'crypto').map((m) => <Link key={m.symbol} className="button ghost" href={`/market/${m.symbol}`}>{m.name}</Link>)}
        </div>
        <p className="note">Any US ticker or major currency pair also works in the search box. Crypto data: Coinbase Exchange.</p>
      </section>
    </>
  );
}
