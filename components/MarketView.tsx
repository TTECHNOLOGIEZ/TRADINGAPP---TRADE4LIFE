'use client';
import { useMemo, useState } from 'react';
import { Verdict, useAnalysis } from './Analyse';
import Chart from './Chart';
import Company from './Company';
import Frames from './Frames';
import News from './News';
import TradingViewEmbed from './TradingViewEmbed';
import type { Quote } from '@/lib/data';
import { formatPrice, snapshot, type Candle } from '@/lib/indicators';
import { TIMEFRAMES, type Market, type Timeframe } from '@/lib/markets';
import { useApi } from '@/lib/useApi';
import { liveChange, useLive } from '@/lib/useLive';

const stamp = (t: number) => new Date(t * 1000).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export default function MarketView({ market }: { market: Market }) {
  const [tf, setTf] = useState<Timeframe>('1h');
  const { data, error, code, loading, stale } = useApi<{ candles: Candle[]; source: string }>(
    `/api/candles?symbol=${market.symbol}&tf=${tf}`,
    60000,
  );
  const { ticks, status } = useLive(market.kind === 'crypto' ? [market.symbol] : []);
  const tick = ticks[market.symbol];
  const { data: quote } = useApi<Quote>(`/api/quote?symbol=${market.symbol}`, market.kind === 'crypto' && status !== 'live' ? 15000 : 60000);
  const price = tick?.price ?? quote?.price;
  const change = quote ? (tick ? liveChange(tick.price, quote) : quote.changePct) : 0;
  const snap = useMemo(() => (data ? snapshot(data.candles) : null), [data]);
  const levels = useMemo(
    () => [
      ...(snap?.support ?? []).map((price) => ({ price, label: 'Support', tone: 'up' as const })),
      ...(snap?.resistance ?? []).map((price) => ({ price, label: 'Resistance', tone: 'down' as const })),
    ],
    [snap],
  );
  const updated = data?.candles.at(-1)?.time;
  const ai = useAnalysis();

  return (
    <>
      <div className="title">
        <div>
          <h1>{market.symbol}</h1>
          <p className="muted">{market.name}</p>
        </div>
        {quote && (
          <p className="price">
            {formatPrice(price)}
            <span className={change >= 0 ? 'up' : 'down'}>
              {change >= 0 ? '▲ up' : '▼ down'} {Math.abs(change).toFixed(2)}% day
            </span>
            <span className="muted">
              {tick ? 'Live · Coinbase Exchange' : `${quote.source} · ${market.kind === 'crypto' ? 'polling · ' : ''}${stamp(quote.time)}`}
            </span>
          </p>
        )}
        <div className="tabs" role="group" aria-label="Timeframe">
          {TIMEFRAMES.map((t) => (
            <button key={t} aria-pressed={t === tf} onClick={() => setTf(t)}>{t}</button>
          ))}
        </div>
      </div>

      <section className="panel">
        {data && <Chart candles={data.candles} dataKey={`${market.symbol}:${tf}`} levels={levels} />}
        {loading && <div className="chart skeleton">Loading candles…</div>}
        {code === 'needs-key' && (
          <>
            <p className="chart-only" role="status">
              <strong>Chart only.</strong> No candle feed is connected for this market, so Trade4Life cannot calculate indicators, levels or
              timeframe agreement here. The AI read gives no levels.
            </p>
            <TradingViewEmbed market={market} tf={tf} />
          </>
        )}
        {stale && <p className="alert" role="status">Could not refresh: {error} Showing the last candles received.</p>}
        {error && !data && code !== 'needs-key' && <p className="alert" role="alert">{error}</p>}
        {data && (
          <p className="note">
            <span className="key brass" /> EMA 20 <span className="key blue" /> EMA 50 · Source: {data.source}
            {updated ? ` · latest candle ${stamp(updated)}` : ''}
          </p>
        )}
      </section>

      <div className="grid">
        <div className="stack">
          {(data || quote) && (
            <section className="panel">
              <h2>AI read</h2>
              <p className="muted">
                Weighs {data ? 'the candles, every timeframe' : 'the latest price'}{market.kind === 'stock' ? ', company figures' : ''} and recent headlines. A second provider checks the read when one is available; if they disagree, confidence drops.
              </p>
              <button disabled={ai.busy} onClick={() => ai.run({ symbol: market.symbol, tf })}>Analyse {market.symbol}</button>
              {ai.status}
              {ai.result && <Verdict result={ai.result} />}
            </section>
          )}
          {snap && (
            <section className="panel">
              <h2>What the numbers say</h2>
              <dl className="stats">
                <div><dt>Trend</dt><dd className={snap.trend === 'up' ? 'up' : snap.trend === 'down' ? 'down' : ''}>{snap.trend}</dd></div>
                <div><dt>RSI 14</dt><dd>{snap.rsi14?.toFixed(1) ?? '—'}</dd></div>
                <div><dt>MACD histogram</dt><dd>{formatPrice(snap.macdHist)}</dd></div>
                <div><dt>ATR 14</dt><dd>{formatPrice(snap.atr14)}</dd></div>
                <div><dt>Support</dt><dd>{snap.support.map(formatPrice).join(' · ') || '—'}</dd></div>
                <div><dt>Resistance</dt><dd>{snap.resistance.map(formatPrice).join(' · ') || '—'}</dd></div>
              </dl>
              <p className="note">Calculated from the candles above. Describes the past; it does not predict.</p>
            </section>
          )}
        </div>
        <div className="stack">
          {data && <Frames symbol={market.symbol} />}
          {market.kind === 'stock' && <Company symbol={market.symbol} />}
          <News symbol={market.symbol} />
        </div>
      </div>
    </>
  );
}
