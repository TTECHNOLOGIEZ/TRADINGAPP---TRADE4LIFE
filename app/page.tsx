'use client';
import Link from 'next/link';
import HeroChart from '@/components/HeroChart';
import News from '@/components/News';
import Odometer from '@/components/Odometer';
import { formatPrice } from '@/lib/indicators';
import { MARKETS } from '@/lib/markets';
import { useApi } from '@/lib/useApi';
import { liveChange, useLive } from '@/lib/useLive';
import type { QuoteResult } from '@/lib/quotes';

const STREAMED = MARKETS.filter((m) => m.kind === 'crypto').map((m) => m.symbol);
const URL_QUOTES = `/api/quotes?symbols=${MARKETS.map((m) => m.symbol).join(',')}`;

function useQuotes() {
  const { ticks, status } = useLive(STREAMED);
  const api = useApi<{ quotes: Record<string, QuoteResult> }>(URL_QUOTES, status === 'live' ? 60000 : 15000);
  const rows = MARKETS.map((m) => {
    const q = api.data?.quotes[m.symbol];
    const tick = ticks[m.symbol];
    const ok = q && 'price' in q ? q : null;
    const change = ok ? (tick ? liveChange(tick.price, ok) : ok.changePct) : 0;
    return { m, q, tick, ok, change };
  });
  return { ...api, status, rows };
}

/** Today's movers, strongest first, drawn from the same quotes as the watchlist. */
function Strength({ rows }: { rows: ReturnType<typeof useQuotes>['rows'] }) {
  const ranked = rows.filter((r) => r.ok).sort((a, b) => b.change - a.change);
  const widest = Math.max(...ranked.map((r) => Math.abs(r.change)), 0.01);
  if (!ranked.length) return null;
  return (
    <section className="panel reveal">
      <h2>Who is moving today</h2>
      <ul className="strength">
        {ranked.map(({ m, change }) => (
          <li key={m.symbol}>
            <Link href={`/market/${m.symbol}`}>{m.symbol}</Link>
            <span className="track" aria-hidden="true">
              <span className={change >= 0 ? 'gain' : 'loss'} style={{ transform: `scaleX(${Math.abs(change) / widest})` }} />
            </span>
            <span className={`num ${change >= 0 ? 'up' : 'down'}`}>{change >= 0 ? '+' : '−'}{Math.abs(change).toFixed(2)}%</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const STEPS = [
  ['Read', 'The levels are calculated from real candles. The AI explains them; it does not invent them.'],
  ['Lock the call', 'Direction, entry trigger, target and the price that proves it wrong, written down before the outcome.'],
  ['Wait', 'Only candles that close after the call can trigger or settle it.'],
  ['Keep score', 'Hits and misses are both counted. A call that never triggered is shown as exactly that.'],
];

function Watchlist({ quotes }: { quotes: ReturnType<typeof useQuotes> }) {
  const { rows, status, error, loading, stale, data } = quotes;
  return (
    <section className="panel">
      <h2>Watchlist</h2>
      <table className="watch">
        <thead>
          <tr><th scope="col">Market</th><th scope="col" className="num">Price</th><th scope="col" className="num">Day</th></tr>
        </thead>
        <tbody>
          {rows.map(({ m, q, tick, ok, change }) => {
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
                      <Odometer value={formatPrice(tick?.price ?? ok.price)} />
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
  const quotes = useQuotes();
  return (
    <>
      <section className="hero">
        <p className="eyebrow">A paper-trading desk</p>
        <h1>
          Read the market. <em>Keep score.</em>
        </h1>
        <div className="pitch">
          <p>The trading desk that proves its record, including its misses. Practise the decision before you risk anything on it.</p>
          <div className="actions">
            <Link className="button" href="/chart-lab">Analyse a screenshot</Link>
            <Link className="button ghost" href="/scorecard">See the scorecard</Link>
          </div>
        </div>
      </section>
      <div className="desk">
        <HeroChart />
        <Watchlist quotes={quotes} />
      </div>
      <section className="story reveal" aria-labelledby="story">
        <h2 id="story">One call, from start to score</h2>
        <ol>
          {STEPS.map(([title, text]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>
      <div className="grid">
        <Strength rows={quotes.rows} />
        <div className="stack">
          <section className="panel reveal">
            <h2>Economy</h2>
            <Macro />
          </section>
          <News />
        </div>
      </div>
    </>
  );
}
