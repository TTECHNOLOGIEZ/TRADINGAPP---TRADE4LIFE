'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatPrice, snapshot, type Candle } from '@/lib/indicators';
import { MARKETS, resolveMarket } from '@/lib/markets';
import type { Trade } from '@/lib/practice';
import { SESSIONS, correlation, crossed, journalStats, sessionState, type Alert } from '@/lib/tools';
import { read, useStored } from '@/lib/useStored';

function Clock() {
  const [now, setNow] = useState<Date>();
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <section className="panel">
      <h2>Market sessions</h2>
      <dl className="stats">
        {SESSIONS.map((s) => {
          const state = now && sessionState(s, now);
          return (
            <div key={s.city}>
              <dt>{s.city}</dt>
              <dd>{state?.time ?? '—'}</dd>
              <dd className={`note ${state?.open ? 'up' : ''}`}>{state ? (state.open ? '● Open' : '○ Closed') : ''}</dd>
            </div>
          );
        })}
      </dl>
      <p className="note">Weekday hours in each city. Holidays are not included.</p>
    </section>
  );
}

function Alerts() {
  const [alerts, save] = useStored<Alert>('t4l.alerts', []);
  const [error, setError] = useState('');
  const waiting = [...new Set(alerts.filter((a) => !a.firedAt).map((a) => a.symbol))].slice(0, 20).join(',');

  useEffect(() => {
    if (!waiting) return;
    const check = async () => {
      try {
        const res = await fetch(`/api/quotes?symbols=${encodeURIComponent(waiting)}`);
        const { quotes } = await res.json();
        const hit = read<Alert[]>('t4l.alerts', []).filter((a) => quotes?.[a.symbol]?.price && crossed(a, quotes[a.symbol].price));
        if (!hit.length) return;
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted')
          for (const a of hit) new Notification(`${a.symbol} ${a.above ? 'rose to' : 'fell to'} ${a.level}`);
        save((all) => all.map((a) => (hit.some((h) => h.id === a.id) ? { ...a, firedAt: Date.now() } : a)));
      } catch {
        // The next check tries again.
      }
    };
    check();
    const timer = setInterval(check, 30_000);
    return () => clearInterval(timer);
  }, [waiting, save]);

  return (
    <section className="panel">
      <h2>Price alerts</h2>
      <form
        className="inline wrap"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          const market = resolveMarket(f.get('symbol'));
          if (!market) return setError('Unknown symbol.');
          setError('');
          if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission();
          save((all) => [{ id: crypto.randomUUID(), symbol: market.symbol, above: f.get('dir') === 'above', level: Number(f.get('level')) }, ...all]);
          form.reset();
        }}
      >
        <input name="symbol" required placeholder="BTC-USD" aria-label="Symbol" />
        <select name="dir" aria-label="Direction"><option value="above">rises to</option><option value="below">falls to</option></select>
        <input name="level" type="number" step="any" min="0.00000001" required placeholder="Price" aria-label="Price level" />
        <button>Add</button>
      </form>
      {error && <p className="alert">{error}</p>}
      {alerts.map((a) => (
        <div key={a.id} className="row entry">
          <span>{a.symbol} {a.above ? '≥' : '≤'} {a.level} {a.firedAt && <strong className="up">· hit {new Date(a.firedAt).toLocaleString()}</strong>}</span>
          <button className="link" onClick={() => save((all) => all.filter((x) => x.id !== a.id))}>Remove</button>
        </div>
      ))}
      <p className="note">Alerts are checked every 30 seconds while this page is open.</p>
    </section>
  );
}

function Scanner() {
  const [rows, setRows] = useState<{ symbol: string; candles: Candle[] }[]>([]);
  const [done, setDone] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all(
      MARKETS.map(async (m) => {
        try {
          const res = await fetch(`/api/candles?symbol=${m.symbol}&tf=1h`);
          return res.ok ? { symbol: m.symbol, candles: (await res.json()).candles as Candle[] } : null;
        } catch {
          return null;
        }
      }),
    ).then((all) => {
      if (!live) return;
      setRows(all.filter((r) => r !== null));
      setDone(true);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <>
      <section className="panel scroll">
        <h2>Screener (1h)</h2>
        {!done && <p className="note">Loading candles…</p>}
        {done && !rows.length && <p className="alert">No candle feed answered.</p>}
        <table>
          <thead><tr><th>Market</th><th className="num">Last</th><th className="num">RSI 14</th><th>Trend</th><th>Flag</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const s = snapshot(r.candles);
              if (!s) return null;
              const flag = s.rsi14 === null ? '—' : s.rsi14 >= 70 ? 'Overbought' : s.rsi14 <= 30 ? 'Oversold' : '—';
              return (
                <tr key={r.symbol}>
                  <th><Link href={`/market/${r.symbol}`}>{r.symbol}</Link></th>
                  <td className="num">{formatPrice(s.last)}</td>
                  <td className="num">{s.rsi14?.toFixed(0) ?? '—'}</td>
                  <td className={s.trend === 'up' ? 'up' : s.trend === 'down' ? 'down' : 'muted'}>{s.trend}</td>
                  <td>{flag}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      {rows.length > 1 && (
        <section className="panel scroll">
          <h2>Correlation of hourly moves</h2>
          <table className="matrix">
            <thead><tr><th />{rows.map((r) => <th key={r.symbol} className="num">{r.symbol.split('-')[0]}</th>)}</tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.symbol}>
                  <th>{a.symbol.split('-')[0]}</th>
                  {rows.map((b) => {
                    const c = correlation(a.candles, b.candles);
                    return <td key={b.symbol} className="num" style={{ background: c === null ? undefined : `rgb(${c > 0 ? '79 195 161' : '239 125 104'} / ${Math.abs(c) * 0.45})` }}>{c?.toFixed(2) ?? '—'}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

function Analytics() {
  const [trades] = useStored<Trade>('t4l.trades', []);
  const s = journalStats(trades);
  const n = (v: number | null) => (v === null ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: 2 }));
  const low = Math.min(...s.curve);
  const span = Math.max(...s.curve) - low || 1;
  const points = s.curve.map((v, i) => `${(i / Math.max(1, s.curve.length - 1)) * 600},${150 - ((v - low) / span) * 140}`).join(' ');
  return (
    <section className="panel">
      <h2>Journal analytics</h2>
      <dl className="stats">
        <div><dt>Expectancy per trade</dt><dd>{n(s.expectancy)}</dd></div>
        <div><dt>Profit factor</dt><dd>{n(s.profitFactor)}</dd></div>
        <div><dt>Average win</dt><dd>{n(s.averageWin)}</dd></div>
        <div><dt>Average loss</dt><dd>{n(s.averageLoss)}</dd></div>
        <div><dt>Max drawdown</dt><dd>{n(s.count ? s.maxDrawdown : null)}</dd></div>
      </dl>
      {s.count ? (
        <svg viewBox="0 0 600 160" role="img" aria-label="Equity curve of closed practice trades" className="curve"><polyline points={points} /></svg>
      ) : (
        <p className="note">Close a practice trade in the <Link href="/journal">journal</Link> to draw your equity curve.</p>
      )}
    </section>
  );
}

export default function Tools() {
  return (
    <>
      <div className="title">
        <div>
          <h1>Trader Tools</h1>
          <p className="muted">Know the session, watch your levels, and measure your own practice.</p>
        </div>
      </div>
      <div className="stack">
        <Clock />
        <div className="grid flush"><Alerts /><Analytics /></div>
        <Scanner />
      </div>
    </>
  );
}
