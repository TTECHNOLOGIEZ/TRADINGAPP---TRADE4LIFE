'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { formatPrice } from '@/lib/indicators';
import { grade, isFinal, type Call } from '@/lib/practice';
import { averageR, planQuality } from '@/lib/quality';
import { useStored } from '@/lib/useStored';

export default function Scorecard() {
  const [calls, save] = useStored<Call>('t4l.calls', []);
  const pending = calls.filter((c) => !isFinal(c.status)).map((c) => c.id).join();

  useEffect(() => {
    if (!pending) return;
    (async () => {
      const graded = new Map<string, Call['status']>();
      for (const call of calls.filter((c) => !isFinal(c.status))) {
        try {
          const res = await fetch(`/api/candles?symbol=${call.market}&tf=${call.timeframe}`);
          if (res.ok) graded.set(call.id, grade(call, (await res.json()).candles));
        } catch {
          // Leave it as it is and try on the next visit.
        }
      }
      save((all) => all.map((c) => ({ ...c, status: graded.get(c.id) ?? c.status })));
    })();
  }, [pending, save]);

  const hit = calls.filter((c) => c.status === 'target hit').length;
  const missed = calls.filter((c) => c.status === 'invalidated').length;
  const average = averageR(calls);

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
        <div>
          <dt>Average result per call</dt>
          <dd className={average === null ? '' : average >= 0 ? 'up' : 'down'}>{average === null ? '—' : `${average >= 0 ? '+' : ''}${average.toFixed(2)}R`}</dd>
        </div>
      </dl>
      <p className="note">
        R is the amount risked: +2R made twice the risk, −1R lost it all. The average says more than the hit rate, but it ignores fees and
        slippage, and a few results mean very little. Kept in this browser only.
      </p>
      <section className="panel scroll">
        {calls.length === 0 ? (
          <p className="note">No calls yet. <Link href="/market/BTC-USD">Analyse a market</Link> to start the record.</p>
        ) : (
          <table>
            <thead>
              <tr><th>Market</th><th>Bias</th><th className="num">Trigger</th><th className="num">Target</th><th className="num">Wrong at</th><th className="num">Reward : risk</th><th>Outcome</th></tr>
            </thead>
            <tbody>
              {calls.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/market/${c.market}`}>{c.market}</Link> <span className="muted">{c.timeframe} · {new Date(c.createdAt * 1000).toLocaleDateString('en-GB')}</span></td>
                  <td>{c.bias}</td>
                  <td className="num">{formatPrice(c.trigger)}</td>
                  <td className="num">{formatPrice(c.target)}</td>
                  <td className="num">{formatPrice(c.invalidation)}</td>
                  <td className="num">{planQuality(c)?.rewardRisk.toFixed(2) ?? '—'}</td>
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
