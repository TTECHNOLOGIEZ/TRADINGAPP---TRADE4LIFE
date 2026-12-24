'use client';
import { useState } from 'react';
import { formatPrice } from '@/lib/indicators';
import { netResult, type Trade } from '@/lib/practice';
import { useStored } from '@/lib/useStored';

const money = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

function CloseForm({ onClose }: { onClose: (exit: number, fees: number) => void }) {
  return (
    <form
      className="inline"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        onClose(Number(f.get('exit')), Number(f.get('fees') || 0));
      }}
    >
      <input name="exit" type="number" step="any" min="0" required placeholder="Exit" aria-label="Exit price" />
      <input name="fees" type="number" step="any" min="0" placeholder="Fees" aria-label="Fees" />
      <button className="ghost">Close</button>
    </form>
  );
}

export default function Journal() {
  const [trades, save] = useStored<Trade>('t4l.trades', []);
  const [filter, setFilter] = useState<'all' | 'open' | 'closed'>('all');
  const results = trades.map(netResult).filter((r): r is number => r !== null);
  const wins = results.filter((r) => r > 0).length;
  const shown = trades.filter((t) => filter === 'all' || (filter === 'open') === (t.exit === undefined));

  return (
    <>
      <div className="title">
        <div>
          <h1>Journal</h1>
          <p className="muted">Practice trades only. Write the reason first, then see whether you were right.</p>
        </div>
      </div>
      <dl className="stats panel">
        <div><dt>Closed trades</dt><dd>{results.length}</dd></div>
        <div><dt>Win rate</dt><dd>{results.length ? `${Math.round((wins / results.length) * 100)}%` : '—'}</dd></div>
        <div><dt>Simulated result</dt><dd>{results.length ? money(results.reduce((a, b) => a + b, 0)) : '—'}</dd></div>
      </dl>
      <div className="grid">
        <form
          className="panel stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const trade: Trade = {
              id: crypto.randomUUID(),
              symbol: String(f.get('symbol')).trim().toUpperCase(),
              side: f.get('side') === 'short' ? 'short' : 'long',
              qty: Number(f.get('qty')),
              entry: Number(f.get('entry')),
              stop: Number(f.get('stop')) || undefined,
              fees: 0,
              reason: String(f.get('reason')).trim(),
              openedAt: Date.now(),
            };
            save((all) => [trade, ...all]);
            e.currentTarget.reset();
          }}
        >
          <h2>New practice trade</h2>
          <label>Symbol<input name="symbol" required maxLength={20} /></label>
          <label>Side<select name="side"><option value="long">Long (expect a rise)</option><option value="short">Short (expect a fall)</option></select></label>
          <label>Units<input name="qty" type="number" step="any" min="0.00000001" required /></label>
          <label>Entry price<input name="entry" type="number" step="any" min="0.00000001" required /></label>
          <label>Stop (where you are wrong)<input name="stop" type="number" step="any" min="0" /></label>
          <label>Why this trade?<textarea name="reason" rows={3} required maxLength={600} /></label>
          <button>Save trade</button>
        </form>
        <section className="panel">
          <h2>Entries</h2>
          <div className="tabs" role="group" aria-label="Filter">
            {(['all', 'open', 'closed'] as const).map((f) => (
              <button key={f} aria-pressed={f === filter} onClick={() => setFilter(f)}>{f}</button>
            ))}
          </div>
          {shown.length === 0 && <p className="note">Nothing here yet. Entries stay in this browser only.</p>}
          {shown.map((t) => {
            const r = netResult(t);
            return (
              <article key={t.id} className="entry">
                <p>
                  <strong>{t.symbol}</strong> {t.side} {t.qty} @ {formatPrice(t.entry)}
                  {t.stop ? ` · stop ${formatPrice(t.stop)}` : ''}
                  {r !== null && <span className={r >= 0 ? 'up' : 'down'}> · exit {formatPrice(t.exit)} · {money(r)}</span>}
                </p>
                <p className="muted">{t.reason}</p>
                {t.exit === undefined && <CloseForm onClose={(exit, fees) => save((all) => all.map((x) => (x.id === t.id ? { ...x, exit, fees } : x)))} />}
                <button className="link" onClick={() => confirm('Delete this entry?') && save((all) => all.filter((x) => x.id !== t.id))}>Delete</button>
              </article>
            );
          })}
        </section>
      </div>
    </>
  );
}
