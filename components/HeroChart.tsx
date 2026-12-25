'use client';
import Link from 'next/link';
import { useState } from 'react';
import Chart from './Chart';
import Terrain from './Terrain';
import type { Candle } from '@/lib/indicators';
import { useApi } from '@/lib/useApi';

const HEIGHT = 380;

export default function HeroChart() {
  const { data, error, stale } = useApi<{ candles: Candle[]; source: string }>('/api/candles?symbol=BTC-USD&tf=1h', 60000);
  const [view, setView] = useState<'terrain' | 'candles'>('terrain');
  const last = data?.candles.at(-1)?.time;
  return (
    <section className="panel hero-chart">
      <div className="hero-head">
        <h2>
          <Link href="/market/BTC-USD">Bitcoin, hourly</Link>
        </h2>
        <div className="tabs" role="group" aria-label="Chart view">
          {(['terrain', 'candles'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
              {v === 'terrain' ? 'Terrain' : 'Candles'}
            </button>
          ))}
        </div>
      </div>
      {/* The height is fixed in every state so nothing below moves. */}
      <div data-intro-chart style={{ height: HEIGHT }}>
        {data ? (
          view === 'terrain' ? <Terrain candles={data.candles} height={HEIGHT} /> : <Chart candles={data.candles} dataKey="BTC-USD:1h" height={HEIGHT} />
        ) : error ? (
          <p className="alert" role="alert">{error}</p>
        ) : (
          <div className="skeleton" style={{ height: HEIGHT }} role="status">Loading candles…</div>
        )}
      </div>
      <p className="note">
        {data && last ? `Source: ${data.source} · latest candle ${new Date(last * 1000).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Source: Coinbase Exchange'}
        {stale ? ' · could not refresh, showing the last candles received' : ''}
        {view === 'terrain' && ' · front ridge is the closing price, each ridge behind is a longer average'}
      </p>
    </section>
  );
}
