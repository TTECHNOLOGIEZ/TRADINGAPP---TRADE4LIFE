import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCandles } from '@/lib/data';
import { atr, ema, rsi, swingLevels, type Candle } from '@/lib/indicators';
import { resolveMarket } from '@/lib/markets';

const candle = (close: number, i: number, high = close + 1, low = close - 1): Candle => ({ time: i, open: close, high, low, close, volume: 1 });

describe('indicators', () => {
  it('seeds the EMA with a simple average', () => {
    expect(ema([1, 2, 3, 4], 3)).toEqual([null, null, 2, 3]);
  });
  it('handles one-way and flat RSI', () => {
    expect(rsi(Array.from({ length: 20 }, (_, i) => i))).toBe(100);
    expect(rsi(Array(20).fill(5))).toBe(50);
    expect(rsi([1, 2])).toBeNull();
  });
  it('averages the true range', () => {
    expect(atr(Array.from({ length: 20 }, (_, i) => candle(10, i)))).toBeCloseTo(2);
  });
  it('finds swing levels on each side of the price', () => {
    const closes = [10, 11, 12, 15, 12, 11, 10, 6, 10, 11, 12, 11, 11, 11];
    const { support, resistance } = swingLevels(closes.map((c, i) => candle(c, i)));
    expect(support).toEqual([5]);
    expect(resistance[0]).toBe(13);
  });
});

describe('resolveMarket', () => {
  it.each([
    ['btcusdt', 'BTC-USD', 'crypto'],
    ['BTC', 'BTC-USD', 'crypto'],
    ['eur/usd', 'EUR-USD', 'fx'],
    ['USDJPY', 'USD-JPY', 'fx'],
    ['NASDAQ:AAPL', 'AAPL', 'stock'],
  ])('%s', (input, symbol, kind) => {
    expect(resolveMarket(input)).toMatchObject({ symbol, kind });
  });
  it('rejects junk', () => {
    expect(resolveMarket('../../etc')).toBeNull();
    expect(resolveMarket(null)).toBeNull();
  });
});

describe('getCandles', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reorders Coinbase rows oldest first', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([[200, 1, 4, 2, 3, 9], [100, 1, 4, 2, 2, 9]])));
    const { candles } = await getCandles(resolveMarket('BTC')!, '1h');
    expect(candles.map((c) => c.time)).toEqual([100, 200]);
    expect(candles[1]).toMatchObject({ low: 1, high: 4, open: 2, close: 3 });
  });
  it('asks for a key for stocks', async () => {
    vi.stubEnv('TWELVEDATA_API_KEY', '');
    await expect(getCandles(resolveMarket('AAPL')!, '1d')).rejects.toMatchObject({ code: 'needs-key' });
  });
});
