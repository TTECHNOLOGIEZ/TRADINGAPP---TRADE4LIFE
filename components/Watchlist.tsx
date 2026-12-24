'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Change } from './Pulse';
import type { Quote } from '@/lib/data';
import { formatPrice, type Candle } from '@/lib/indicators';
import { MARKETS, resolveMarket, type Market } from '@/lib/markets';
import { useApi } from '@/lib/useApi';
import { useStored } from '@/lib/useStored';

const DEFAULT = MARKETS.map((m) => m.symbol);

function Spark({ symbol }: { symbol: string }) {
  const { data } = useApi<{ candles: Candle[] }>(`/api/candles?symbol=${symbol}&tf=1h`, 300000);
  const closes = data?.candles.slice(-25).map((c) => c.close) ?? [];
  if (closes.length < 2) return null;
  const [low, high] = [Math.min(...closes), Math.max(...closes)];
  const points = closes.map((c, i) => `${((i / (closes.length - 1)) * 90).toFixed(1)},${(25 - ((c - low) / (high - low || 1)) * 22).toFixed(1)}`).join(' ');
  return (
    <svg className={closes.at(-1)! >= closes[0] ? 'up' : 'down'} width="90" height="28" viewBox="0 0 90 28" role="img" aria-label="Last 24 hours">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function Row({ market, onRemove }: { market: Market; onRemove?: () => void }) {
  const { data, error, loading } = useApi<Quote>(`/api/quote?symbol=${market.symbol}`, 60000);
  return (
    <tr>
      <th scope="row">
        <Link href={`/market/${market.symbol}`}>
          <strong>{market.symbol}</strong>
          {market.name !== market.symbol && <span>{market.name}</span>}
        </Link>
      </th>
      <td className="spark">{market.kind === 'crypto' && <Spark symbol={market.symbol} />}</td>
      {data ? (
        <>
          <td className="num">{formatPrice(data.price)}</td>
          <td className="num"><Change value={data.changePct} /></td>
        </>
      ) : (
        <td className="num muted" colSpan={2} title={error}>{loading ? '…' : 'Unavailable'}</td>
      )}
      {onRemove && <td className="num"><button className="link" onClick={onRemove} aria-label={`Remove ${market.symbol}`}>Remove</button></td>}
    </tr>
  );
}

export default function Watchlist() {
  const [symbols, save] = useStored<string>('t4l.watch', DEFAULT);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState('');
  const [bad, setBad] = useState(false);
  const update = (next: (current: string[]) => string[]) => save((stored) => next(stored.length ? stored : DEFAULT));
  const markets = symbols.map(resolveMarket).filter((m): m is Market => m !== null);

  return (
    <section className="panel">
      <div className="head">
        <h2>Your watchlist</h2>
        <button className="link" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit'}</button>
      </div>
      {editing && (
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            const market = resolveMarket(query);
            if (!market) return setBad(true);
            update((all) => (all.includes(market.symbol) ? all : [market.symbol, ...all].slice(0, 20)));
            setQuery('');
          }}
        >
          <input value={query} aria-label="Symbol to add" aria-invalid={bad} placeholder="Add DOGE, MSFT, USDJPY" onChange={(e) => { setQuery(e.target.value); setBad(false); }} />
          <button>Add</button>
        </form>
      )}
      <table className="watch">
        <thead>
          <tr>
            <th scope="col">Market</th><th scope="col" className="spark">24 hours</th><th scope="col" className="num">Price</th><th scope="col" className="num">Day</th>
            {editing && <th scope="col"><span className="sr">Remove</span></th>}
          </tr>
        </thead>
        <tbody>
          {markets.map((m) => <Row key={m.symbol} market={m} onRemove={editing ? () => update((all) => all.filter((s) => s !== m.symbol)) : undefined} />)}
        </tbody>
      </table>
      <p className="note">Crypto from Coinbase, stocks from Finnhub, currencies from ECB daily rates. Saved in this browser.</p>
    </section>
  );
}
