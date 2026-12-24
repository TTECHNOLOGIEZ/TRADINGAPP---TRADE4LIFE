'use client';
import { useEffect, useRef } from 'react';
import { CandlestickSeries, ColorType, LineSeries, LineStyle, createChart, type UTCTimestamp } from 'lightweight-charts';
import { ema, type Candle } from '@/lib/indicators';

type Level = { price: number; label: string; tone: 'up' | 'down' | 'brass' };
const TONE = { up: '#4fc3a1', down: '#ef7d68', brass: '#d0a752' };

export default function Chart({ candles, levels = [], height = 420 }: { candles: Candle[]; levels?: Level[]; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current || candles.length === 0) return;
    const chart = createChart(ref.current, {
      height,
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#93a89e', fontFamily: 'IBM Plex Mono, monospace' },
      grid: { vertLines: { color: '#172923' }, horzLines: { color: '#172923' } },
      rightPriceScale: { borderColor: '#24392f' },
      timeScale: { borderColor: '#24392f', timeVisible: true },
    });
    const last = candles.at(-1)!.close;
    const precision = last >= 10 ? 2 : last >= 1 ? 4 : 6;
    const priceFormat = { type: 'price' as const, precision, minMove: 1 / 10 ** precision };
    const series = chart.addSeries(CandlestickSeries, {
      upColor: TONE.up, downColor: TONE.down, borderVisible: false, wickUpColor: TONE.up, wickDownColor: TONE.down, priceFormat,
    });
    series.setData(candles.map((c) => ({ ...c, time: c.time as UTCTimestamp })));

    for (const [period, color] of [[20, '#d0a752'], [50, '#7aa7d9']] as const) {
      const line = chart.addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, priceFormat });
      const values = ema(candles.map((c) => c.close), period);
      line.setData(candles.flatMap((c, i) => (values[i] === null ? [] : [{ time: c.time as UTCTimestamp, value: values[i]! }])));
    }
    for (const l of levels) {
      series.createPriceLine({ price: l.price, title: l.label, color: TONE[l.tone], lineStyle: LineStyle.Dashed, lineWidth: 1 });
    }
    chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, candles.length - 120), to: candles.length + 4 });
    return () => chart.remove();
  }, [candles, levels, height]);

  return <div ref={ref} className="chart" style={{ height }} role="img" aria-label="Candlestick price chart with 20 and 50 period averages" />;
}
