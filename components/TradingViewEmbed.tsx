'use client';
import { useEffect, useRef } from 'react';
import type { Market, Timeframe } from '@/lib/markets';

/** Display-only chart for stocks and FX when no candle key is configured. */
export default function TradingViewEmbed({ market, tf }: { market: Market; tf: Timeframe }) {
  const ref = useRef<HTMLDivElement>(null);
  const symbol = market.kind === 'fx' ? `FX:${market.symbol.replace('-', '')}` : market.symbol;

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const script = document.createElement('script');
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    script.async = true;
    script.textContent = JSON.stringify({
      symbol, interval: { '15m': '15', '1h': '60', '1d': 'D' }[tf], theme: 'dark', autosize: true, allow_symbol_change: false,
    });
    host.replaceChildren(script);
    return () => host.replaceChildren();
  }, [symbol, tf]);

  return (
    <>
      <div ref={ref} className="tradingview-widget-container chart" style={{ height: 420 }} />
      <p className="note">
        Chart by <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView</a>. Indicators and AI reads for
        this market need a candle feed (TWELVEDATA_API_KEY), or upload a screenshot in the Chart Lab.
      </p>
    </>
  );
}
