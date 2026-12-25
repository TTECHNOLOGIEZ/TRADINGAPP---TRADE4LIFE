'use client';
import { useEffect, useRef } from 'react';
import {
  CandlestickSeries, ColorType, LineSeries, LineStyle, createChart,
  type IChartApi, type IPriceLine, type ISeriesApi, type UTCTimestamp,
} from 'lightweight-charts';
import { planUpdate } from '@/lib/chartData';
import { ema, type Candle } from '@/lib/indicators';

export type Level = { price: number; label: string; tone: 'up' | 'down' | 'brass' };
const TONE = { up: '#4fc3a1', down: '#ef7d68', brass: '#d0a752' };
const EMAS = [[20, '#d0a752'], [50, '#7aa7d9']] as const;
const NONE: Level[] = [];

type Handles = {
  chart: IChartApi;
  series: ISeriesApi<'Candlestick'>;
  lines: ISeriesApi<'Line'>[];
  levels: IPriceLine[];
  shown: Candle[];
  key: string;
};

const bar = (c: Candle) => ({ time: c.time as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close });

/** `dataKey` names the series (market and timeframe). A new key refits; new candles keep zoom and pan. */
export default function Chart({ candles, dataKey, levels = NONE, height = 420 }: { candles: Candle[]; dataKey: string; levels?: Level[]; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const handles = useRef<Handles | null>(null);

  // Created once. Data and levels are applied by the effects below.
  useEffect(() => {
    if (!ref.current) return;
    const chart = createChart(ref.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#93a89e', fontFamily: 'IBM Plex Mono, monospace' },
      grid: { vertLines: { color: '#172923' }, horzLines: { color: '#172923' } },
      rightPriceScale: { borderColor: '#24392f' },
      timeScale: { borderColor: '#24392f', timeVisible: true },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: TONE.up, downColor: TONE.down, borderVisible: false, wickUpColor: TONE.up, wickDownColor: TONE.down,
    });
    const lines = EMAS.map(([, color]) => chart.addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }));
    handles.current = { chart, series, lines, levels: [], shown: [], key: '' };
    return () => {
      handles.current = null;
      chart.remove();
    };
  }, []);

  useEffect(() => {
    const h = handles.current;
    if (!h || candles.length === 0) return;
    const plan = h.key === dataKey ? planUpdate(h.shown, candles) : ({ type: 'reset' } as const);
    const averages = EMAS.map(([period]) => ema(candles.map((c) => c.close), period));
    const point = (line: number, i: number) => ({ time: candles[i].time as UTCTimestamp, value: averages[line][i]! });
    const setAll = () => {
      h.series.setData(candles.map(bar));
      h.lines.forEach((l, n) => l.setData(candles.flatMap((_, i) => (averages[n][i] === null ? [] : [point(n, i)]))));
    };

    if (plan.type === 'update') {
      for (let i = plan.from; i < candles.length; i++) {
        h.series.update(bar(candles[i]));
        h.lines.forEach((l, n) => averages[n][i] !== null && l.update(point(n, i)));
      }
    } else if (plan.type === 'reset') {
      const fresh = h.key !== dataKey;
      const range = fresh ? null : h.chart.timeScale().getVisibleRange();
      const last = candles.at(-1)!.close;
      const precision = last >= 10 ? 2 : last >= 1 ? 4 : 6;
      const priceFormat = { type: 'price' as const, precision, minMove: 1 / 10 ** precision };
      [h.series, ...h.lines].forEach((s) => s.applyOptions({ priceFormat }));
      setAll();
      if (range) h.chart.timeScale().setVisibleRange(range);
      else h.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, candles.length - 120), to: candles.length + 4 });
    }
    h.shown = candles;
    h.key = dataKey;
  }, [candles, dataKey]);

  useEffect(() => {
    const h = handles.current;
    if (!h) return;
    levels.forEach((l, i) => {
      const options = { price: l.price, title: l.label, color: TONE[l.tone], lineStyle: LineStyle.Dashed, lineWidth: 1 as const };
      if (h.levels[i]) h.levels[i].applyOptions(options);
      else h.levels[i] = h.series.createPriceLine(options);
    });
    h.levels.splice(levels.length).forEach((line) => h.series.removePriceLine(line));
  }, [levels]);

  return <div ref={ref} className="chart" style={{ height }} role="img" aria-label={summary(candles, dataKey)} />;
}

/** A sentence a screen reader can use in place of the picture. */
function summary(candles: Candle[], dataKey: string) {
  const shown = candles.slice(-120);
  if (shown.length < 2) return 'Price chart with no data yet';
  const [first, last] = [shown[0].close, shown.at(-1)!.close];
  const direction = last > first ? 'up' : last < first ? 'down' : 'unchanged';
  return `Candlestick chart, ${dataKey.replace(':', ' ')}. Last close ${last}, ${direction} from ${first} over ${shown.length} candles. 20 and 50 period averages shown.`;
}
