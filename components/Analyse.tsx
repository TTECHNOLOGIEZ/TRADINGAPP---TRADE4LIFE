'use client';
import { useState } from 'react';
import type { Analysis, ChartReading } from '@/lib/analysis';
import { formatPrice } from '@/lib/indicators';

export type Result = {
  analysis: Analysis;
  reading?: ChartReading;
  warnings: string[];
  provider: string;
  market: string | null;
  timeframe: string | null;
  price: number | null;
  createdAt: number;
};

export function useAnalysis(onResult?: (r: Result) => void) {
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
      onResult?.(json);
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
      {busy && <p className="note">Reading the evidence. This can take up to half a minute…</p>}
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
  const { analysis: a, reading } = result;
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
        </dl>
      )}
      <Points title="Why" items={a.reasons} />
      <Points title="The case against" items={a.counterCase} />
      <Points title="Risks" items={a.risks} />
      {reading && <Points title="Seen in your image" items={reading.observations} />}
      <p className="note">Written by AI ({result.provider}). It can be wrong. Not financial advice.</p>
    </article>
  );
}
