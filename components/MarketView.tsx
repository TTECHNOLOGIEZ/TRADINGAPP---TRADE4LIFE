'use client';
import { useMemo, useState } from 'react';
import { Verdict, useAnalysis } from './Analyse';
import Chart from './Chart';
import News from './News';
import TradingViewEmbed from './TradingViewEmbed';
import { formatPrice, snapshot, type Candle } from '@/lib/indicators';
import { TIMEFRAMES, type Market, type Timeframe } from '@/lib/markets';
import { useApi } from '@/lib/useApi';

export default function MarketView({ market }: { market: Market }) {
  const [tf, setTf] = useState<Timeframe>('1h');
  const { data, error, code, loading } = useApi<{ candles: Candle[]; source: string }>(
    `/api/candles?symbol=${market.symbol}&tf=${tf}`,
    60000,
  );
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
        {snap && (
          <p className="price">
            {formatPrice(snap.last)}
            <span className={snap.changePct >= 0 ? 'up' : 'down'}>
              {snap.changePct >= 0 ? '▲' : '▼'} {Math.abs(snap.changePct).toFixed(2)}% this candle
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
        {data && <Chart candles={data.candles} levels={levels} />}
        {loading && <div className="chart skeleton">Loading candles…</div>}
        {code === 'needs-key' && <TradingViewEmbed market={market} tf={tf} />}
        {error && code !== 'needs-key' && <p className="alert" role="alert">{error}</p>}
        {data && (
          <p className="note">
            <span className="key brass" /> EMA 20 <span className="key blue" /> EMA 50 · Source: {data.source}
            {updated ? ` · latest candle ${new Date(updated * 1000).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}
          </p>
        )}
      </section>

      <div className="grid">
        <div className="stack">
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
          {data && (
            <section className="panel">
              <h2>AI read</h2>
              <button disabled={ai.busy} onClick={() => ai.run({ symbol: market.symbol, tf })}>Analyse {market.symbol}</button>
              {ai.status}
              {ai.result && <Verdict result={ai.result} />}
            </section>
          )}
        </div>
        <News symbol={market.symbol} />
      </div>
    </>
  );
}
