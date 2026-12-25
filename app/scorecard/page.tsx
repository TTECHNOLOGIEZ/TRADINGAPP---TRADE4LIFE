'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatPrice } from '@/lib/indicators';
import { isFinal, type Call } from '@/lib/practice';
import { useStored } from '@/lib/useStored';
import { MAX_GRADE } from '@/lib/validate';

export default function Scorecard() {
  const [calls, save] = useStored<Call>('t4l.calls', []);
  const pending = calls.filter((c) => !isFinal(c.status)).map((c) => c.id).join();
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (!pending) return;
    (async () => {
      const open = calls.filter((c) => !isFinal(c.status));
      try {
        for (let i = 0; i < open.length; i += MAX_GRADE) {
          const res = await fetch('/api/grade', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ calls: open.slice(i, i + MAX_GRADE) }),
          });
          if (!res.ok) throw new Error();
          const { statuses } = (await res.json()) as { statuses: Record<string, Call['status']> };
          save((all) => all.map((c) => ({ ...c, status: statuses[c.id] ?? c.status })));
        }
        setProblem('');
      } catch {
        setProblem('Could not check the open calls just now. The outcomes shown are from the last check.');
      }
    })();
  }, [pending, save]);

  const hit = calls.filter((c) => c.status === 'target hit').length;
  const missed = calls.filter((c) => c.status === 'invalidated').length;

  return (
    <>
      <div className="title">
        <div>
          <h1>Scorecard</h1>
          <p className="muted">Every directional AI read you have requested, checked against what happened next.</p>
        </div>
      </div>
      <dl className="stats panel">
        <div><dt>Target hit</dt><dd className="up">{hit}</dd></div>
        <div><dt>Invalidated</dt><dd className="down">{missed}</dd></div>
        <div><dt>Hit rate</dt><dd>{hit + missed ? `${Math.round((hit / (hit + missed)) * 100)}%` : '—'}</dd></div>
      </dl>
      <p className="note">
        A hit rate alone does not show profit: it ignores how far the target and stop were, fees and slippage. A few results mean very
        little. Kept in this browser only.
      </p>
      {problem && <p className="alert" role="status">{problem}</p>}
      <section className="panel scroll">
        {calls.length === 0 ? (
          <p className="note">No calls yet. <Link href="/market/BTC-USD">Analyse a market</Link> to start the record.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Market</th><th>Bias</th><th className="num">Trigger</th><th className="num">Target</th><th className="num">Wrong at</th><th>Outcome</th></tr>
            </thead>
            <tbody>
              {calls.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/market/${c.market}`}>{c.market}</Link> <span className="muted">{c.timeframe} · {new Date(c.createdAt * 1000).toLocaleDateString('en-GB')}</span></td>
                  <td>{c.bias}</td>
                  <td className="num">{formatPrice(c.trigger)}</td>
                  <td className="num">{formatPrice(c.target)}</td>
                  <td className="num">{formatPrice(c.invalidation)}</td>
                  <td className={c.status === 'target hit' ? 'up' : c.status === 'invalidated' ? 'down' : 'muted'}>{c.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
