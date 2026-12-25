'use client';
import { useMemo, useState } from 'react';
import Chart from '@/components/Chart';
import { formatPrice, type Candle } from '@/lib/indicators';
import { MARKETS } from '@/lib/markets';
import { useApi } from '@/lib/useApi';

const START = 100;

function Session({ candles, symbol }: { candles: Candle[]; symbol: string }) {
  const [at, setAt] = useState(Math.min(START, candles.length));
  const [entry, setEntry] = useState<number | null>(null);
  const [total, setTotal] = useState(0);
  const visible = useMemo(() => candles.slice(0, at), [candles, at]);
  const levels = useMemo(() => (entry ? [{ price: entry, label: 'Your entry', tone: 'brass' as const }] : []), [entry]);
  const price = visible.at(-1)!.close;
  const open = entry === null ? 0 : ((price - entry) / entry) * 100;
  const done = at >= candles.length;

  return (
    <section className="panel">
      <Chart candles={visible} dataKey={`${symbol}:1h`} levels={levels} />
      <div className="actions">
        <button disabled={done} onClick={() => setAt(at + 1)}>Next candle</button>
        <button className="ghost" disabled={done} onClick={() => setAt(Math.min(at + 10, candles.length))}>Skip 10</button>
        {entry === null ? (
          <button className="ghost" disabled={done} onClick={() => setEntry(price)}>Buy at {formatPrice(price)}</button>
        ) : (
          <button className="ghost" onClick={() => { setTotal(total + open); setEntry(null); }}>Sell at {formatPrice(price)}</button>
        )}
      </div>
      <dl className="stats" aria-live="polite">
        <div><dt>Open trade</dt><dd className={open >= 0 ? 'up' : 'down'}>{entry === null ? '—' : `${open.toFixed(2)}%`}</dd></div>
        <div><dt>Closed trades, summed</dt><dd className={total >= 0 ? 'up' : 'down'}>{total.toFixed(2)}%</dd></div>
        <div><dt>Candles left</dt><dd>{candles.length - at}</dd></div>
      </dl>
      <p className="note">Practice only. Fees and slippage are not included.</p>
    </section>
  );
}

export default function Replay() {
  const [symbol, setSymbol] = useState('BTC-USD');
  const { data, error, loading } = useApi<{ candles: Candle[] }>(`/api/candles?symbol=${symbol}&tf=1h`);
  return (
    <>
      <div className="title">
        <div>
          <h1>Replay</h1>
          <p className="muted">Step through recent hourly candles and practise deciding without seeing what comes next.</p>
        </div>
        <label>
          Market
          <select value={symbol} onChange={(e) => setSymbol(e.target.value)}>
            {MARKETS.filter((m) => m.kind === 'crypto').map((m) => <option key={m.symbol}>{m.symbol}</option>)}
          </select>
        </label>
      </div>
      {loading && <div className="panel skeleton">Loading candles…</div>}
      {error && <p className="alert">{error}</p>}
      {data && <Session key={symbol} symbol={symbol} candles={data.candles} />}
    </>
  );
}
