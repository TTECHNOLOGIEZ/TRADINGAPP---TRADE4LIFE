'use client';
import Link from 'next/link';
import { formatPrice } from '@/lib/indicators';
import type { Mover, Pulse } from '@/lib/pulse';
import { useApi } from '@/lib/useApi';

export const usePulse = () => useApi<Pulse>('/api/pulse', 60000);

export function Change({ value }: { value: number }) {
  return <span className={value >= 0 ? 'up' : 'down'}>{value >= 0 ? '▲' : '▼'} {Math.abs(value).toFixed(2)}%</span>;
}

export function MoodPanel() {
  const { data, error } = usePulse();
  const mood = data?.mood;
  const rising = data?.markets.filter((m) => m.changePct > 0).length ?? 0;
  const breadth = data?.markets.length ? Math.round((rising / data.markets.length) * 100) : null;
  return (
    <section className="panel mood" aria-label="Crypto market mood">
      <p className="eyebrow">Crypto mood today</p>
      {!data && !error && <p className="note">Loading…</p>}
      {(error || (data && !mood)) && <p className="note">The mood index is unavailable right now.</p>}
      {mood && (
        <>
          <p className="mood-value">{mood.value}<span>{mood.label}</span></p>
          <div className="meter" role="meter" aria-label="Fear and greed" aria-valuemin={0} aria-valuemax={100} aria-valuenow={mood.value} aria-valuetext={`${mood.value}, ${mood.label}`}>
            <i style={{ left: `${mood.value}%` }} />
          </div>
          <p className="ends"><span>Fear</span><span>Greed</span></p>
          <p className="note">
            {mood.previous !== null && `Yesterday ${mood.previous}. `}
            <a href="https://alternative.me/crypto/fear-and-greed-index/" target="_blank" rel="noreferrer">Alternative.me index</a>
          </p>
        </>
      )}
      {breadth !== null && <p className="breadth"><strong>{breadth}%</strong> of the {data!.markets.length} most traded coins are up over 24 hours.</p>}
    </section>
  );
}

function List({ title, items }: { title: string; items: Mover[] }) {
  return (
    <div>
      <h3>{title}</h3>
      <ul className="movers">
        {items.map((m) => (
          <li key={m.symbol}>
            <Link href={`/market/${m.symbol}`}>
              <strong>{m.symbol.replace('-USD', '')}</strong>
              <span className="num">{formatPrice(m.price)}</span>
              <span className="num"><Change value={m.changePct} /></span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Movers() {
  const { data, error } = usePulse();
  const sorted = [...(data?.markets ?? [])].sort((a, b) => b.changePct - a.changePct);
  return (
    <section className="panel">
      <h2>Biggest crypto moves, 24 hours</h2>
      {error && <p className="note">{error}</p>}
      {!data && !error && <p className="note">Loading…</p>}
      {data && (
        <div className="halves">
          <List title="Up" items={sorted.filter((m) => m.changePct > 0).slice(0, 5)} />
          <List title="Down" items={sorted.filter((m) => m.changePct < 0).reverse().slice(0, 5)} />
        </div>
      )}
      <p className="note">Among the most traded dollar pairs on Coinbase. <Link href="/markets">See the full map</Link></p>
    </section>
  );
}
