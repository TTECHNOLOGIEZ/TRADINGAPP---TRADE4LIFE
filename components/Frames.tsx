'use client';
import type { Confluence, Frame } from '@/lib/confluence';
import { useApi } from '@/lib/useApi';

const ICON = { up: '▲', down: '▼', sideways: '◆' };
const tone = (n: number) => (n > 0 ? 'up' : n < 0 ? 'down' : 'muted');

export default function Frames({ symbol }: { symbol: string }) {
  const { data } = useApi<{ frames: Frame[]; confluence: Confluence }>(`/api/frames?symbol=${symbol}`, 120000);
  if (!data) return null;
  const { label, score, max } = data.confluence;
  return (
    <section className="panel">
      <h2>Do the timeframes agree?</h2>
      <p className={`bias ${label === 'aligned up' ? 'up' : label === 'aligned down' ? 'down' : ''}`}>
        {label} <span>score {score > 0 ? '+' : ''}{score} of ±{max}</span>
      </p>
      <table>
        <thead>
          <tr><th scope="col">Timeframe</th><th scope="col">Trend</th><th scope="col" className="num">RSI</th><th scope="col" className="num">Votes</th></tr>
        </thead>
        <tbody>
          {data.frames.map((f) => (
            <tr key={f.tf}>
              <td>{f.tf}</td>
              <td className={f.trend === 'up' ? 'up' : f.trend === 'down' ? 'down' : 'muted'}>{ICON[f.trend]} {f.trend}</td>
              <td className="num">{f.rsi14?.toFixed(0) ?? '—'}</td>
              <td className={`num ${tone(f.score)}`}>{f.score > 0 ? '+' : ''}{f.score}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">Trend, MACD and RSI each vote once per timeframe. Agreement describes now; it is not a forecast.</p>
    </section>
  );
}
