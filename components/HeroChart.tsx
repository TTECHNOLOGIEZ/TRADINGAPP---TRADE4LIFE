'use client';
import Link from 'next/link';
import Chart from './Chart';
import type { Candle } from '@/lib/indicators';
import { useApi } from '@/lib/useApi';

const HEIGHT = 340;

export default function HeroChart() {
  const { data, error, stale } = useApi<{ candles: Candle[]; source: string }>('/api/candles?symbol=BTC-USD&tf=1h', 60000);
  const last = data?.candles.at(-1)?.time;
  return (
    <section className="panel hero-chart">
      <h2>
        <Link href="/market/BTC-USD">Bitcoin, hourly</Link>
      </h2>
      {/* The height is fixed in every state so nothing below moves. */}
      <div data-intro-chart style={{ height: HEIGHT }}>
        {data ? (
          <Chart candles={data.candles} dataKey="BTC-USD:1h" height={HEIGHT} />
        ) : error ? (
          <p className="alert" role="alert">{error}</p>
        ) : (
          <div className="skeleton" style={{ height: HEIGHT }} role="status">Loading candles…</div>
        )}
      </div>
      <p className="note">
        {data && last ? `Source: ${data.source} · latest candle ${new Date(last * 1000).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Source: Coinbase Exchange'}
        {stale ? ' · could not refresh, showing the last candles received' : ''}
      </p>
    </section>
  );
}
