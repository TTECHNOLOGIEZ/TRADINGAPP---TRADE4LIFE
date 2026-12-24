'use client';
import { useState } from 'react';
import { positionSize } from '@/lib/practice';

const FIELDS = [
  ['account', 'Account size'],
  ['risk', 'Risk per trade (%)'],
  ['entry', 'Entry price'],
  ['stop', 'Stop price'],
  ['target', 'Target price (optional)'],
] as const;

export default function Risk() {
  const [v, setV] = useState<Record<string, string>>({ account: '1000', risk: '1', entry: '', stop: '', target: '' });
  const r = positionSize(Number(v.account), Number(v.risk), Number(v.entry), Number(v.stop), Number(v.target) || undefined);
  const show = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 6 });

  return (
    <>
      <div className="title">
        <div>
          <h1>Position size</h1>
          <p className="muted">Decide what you can lose before deciding how much to buy.</p>
        </div>
      </div>
      <div className="grid">
        <form className="panel stack" onSubmit={(e) => e.preventDefault()}>
          {FIELDS.map(([key, label]) => (
            <label key={key}>
              {label}
              <input type="number" step="any" min="0" inputMode="decimal" value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} />
            </label>
          ))}
        </form>
        <section className="panel" aria-live="polite">
          <h2>Result</h2>
          {r ? (
            <>
              <dl className="stats">
                <div><dt>Money at risk</dt><dd>{show(r.riskAmount)}</dd></div>
                <div><dt>Units</dt><dd>{show(r.units)}</dd></div>
                <div><dt>Position value</dt><dd>{show(r.value)}</dd></div>
                <div><dt>Reward to risk</dt><dd>{r.rewardRisk ? `${r.rewardRisk.toFixed(2)} : 1` : '—'}</dd></div>
              </dl>
              {r.value > Number(v.account) && <p className="alert">This position is larger than the account, so it would need borrowing. Losses can exceed what you planned.</p>}
              <p className="note">Gaps and fees can make a real loss bigger than the figure above.</p>
            </>
          ) : (
            <p className="note">Enter an entry and a stop price that differ.</p>
          )}
        </section>
      </div>
    </>
  );
}
