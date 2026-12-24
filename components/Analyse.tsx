'use client';
import { useState } from 'react';
import type { Analysis, ChartReading } from '@/lib/analysis';
import { formatPrice } from '@/lib/indicators';
import type { Call } from '@/lib/practice';
import type { Quality } from '@/lib/quality';
import { read, write } from '@/lib/useStored';

export type Result = {
  analysis: Analysis;
  quality: Quality | null;
  ruleBased: boolean;
  reading?: ChartReading;
  warnings: string[];
  provider: string;
  market: string | null;
  timeframe: string | null;
  price: number | null;
  createdAt: number;
};

/** The AI's levels, ready to draw on a chart. */
export function planLevels(a?: Analysis) {
  if (!a || a.trigger === null || a.target === null || a.invalidation === null) return [];
  return [
    { price: a.target, label: 'Target', tone: 'up' as const },
    { price: a.trigger, label: 'Trigger', tone: 'brass' as const },
    { price: a.invalidation, label: 'Wrong if', tone: 'down' as const },
  ];
}

/** Puts a gradable AI read (market, direction and levels) on the scorecard. */
function record({ analysis: a, market, timeframe, createdAt, ruleBased }: Result) {
  if (ruleBased || !market || !timeframe || a.bias === 'neutral' || a.target === null) return;
  const calls = read<Call[]>('t4l.calls', []);
  const id = `${market}-${timeframe}-${createdAt}`;
  // The first read for a candle is the one that counts; re-rolling cannot replace it.
  if (calls.some((c) => c.id === id)) return;
  const call: Call = { id, market, timeframe, bias: a.bias, trigger: a.trigger!, target: a.target, invalidation: a.invalidation!, createdAt, status: 'waiting' };
  write('t4l.calls', [call, ...calls].slice(0, 100));
}

export function useAnalysis() {
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState('');

  async function run(body: object) {
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-access-code': code },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.code === 'needs-code') setNeedsCode(true);
        throw new Error(json.error);
      }
      setResult(json);
      record(json);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'The analysis failed.');
    } finally {
      setBusy(false);
    }
  }

  const status = (
    <div aria-live="polite">
      {needsCode && (
        <input type="password" placeholder="Access code" aria-label="Access code" value={code} onChange={(e) => setCode(e.target.value)} />
      )}
      {busy && <p className="note">Reading the evidence. This can take up to a minute…</p>}
      {error && <p className="alert">{error}</p>}
    </div>
  );
  return { result, busy, run, status };
}

function Points({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <ul>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
    </>
  );
}

export function Verdict({ result }: { result: Result }) {
  const { analysis: a, reading, quality } = result;
  const tone = a.bias === 'bullish' ? 'up' : a.bias === 'bearish' ? 'down' : '';
  return (
    <article className="verdict">
      {result.warnings.map((w) => <p className="alert" key={w}>{w}</p>)}
      <p className={`bias ${tone}`}>
        {a.bias === 'bullish' ? '▲ ' : a.bias === 'bearish' ? '▼ ' : '◆ '}
        {a.bias} <span>{a.confidence} confidence{result.market ? ` · ${result.market}` : ''}{result.timeframe ? ` · ${result.timeframe}` : ''}</span>
      </p>
      <p>{a.summary}</p>
      {a.target !== null && (
        <dl className="stats">
          <div><dt>Trigger</dt><dd>{formatPrice(a.trigger)}</dd></div>
          <div><dt>Target</dt><dd>{formatPrice(a.target)}</dd></div>
          <div><dt>Wrong if it reaches</dt><dd>{formatPrice(a.invalidation)}</dd></div>
          {quality && <div><dt>Reward to risk</dt><dd>{quality.rewardRisk.toFixed(2)} : 1</dd></div>}
          {quality && <div><dt>Must be right over</dt><dd>{Math.ceil(quality.breakEvenPct)}%</dd></div>}
        </dl>
      )}
      <Points title="Why" items={a.reasons} />
      <Points title="The case against" items={a.counterCase} />
      <Points title="Risks" items={a.risks} />
      {reading && <Points title="Seen in your image" items={reading.observations} />}
      <p className="note">{result.ruleBased ? 'Built from calculated figures without AI.' : `Written by AI (${result.provider}).`} It can be wrong. Not financial advice.</p>
    </article>
  );
}
