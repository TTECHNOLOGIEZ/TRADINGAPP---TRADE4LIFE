import { describe, expect, it } from 'vitest';
import { planUpdate } from '@/lib/chartData';
import { gradeFromStart } from '@/lib/grading';
import { guard } from '@/lib/guard';
import { securityHeaders } from '@/lib/headers';
import { backoff, createFeed, parseTick, type LiveStatus } from '@/lib/live';
import { migrate } from '@/lib/migrate';
import type { Call } from '@/lib/practice';
import { batchQuotes } from '@/lib/quotes';
import { parseCalls } from '@/lib/validate';

const c = (time: number, close = 100, high = close + 1, low = close - 1) => ({ time, open: close, high, low, close, volume: 1 });

describe('planUpdate', () => {
  const prev = [c(1), c(2), c(3)];
  it('changes nothing for identical data', () => expect(planUpdate(prev, [c(1), c(2), c(3)])).toEqual({ type: 'none' }));
  it('updates the forming candle', () => expect(planUpdate(prev, [c(1), c(2), c(3, 105)])).toEqual({ type: 'update', from: 2 }));
  it('appends new candles, even as old ones slide away', () => expect(planUpdate(prev, [c(2), c(3), c(4)])).toEqual({ type: 'update', from: 2 }));
  it('resets when history changes', () => expect(planUpdate(prev, [c(1, 90), c(2), c(3)])).toEqual({ type: 'reset' }));
  it('resets when data goes backwards', () => expect(planUpdate(prev, [c(1), c(2)])).toEqual({ type: 'reset' }));
});

const HOUR = 3600;
const call: Call = { id: 'a', market: 'BTC-USD', timeframe: '1h', bias: 'bullish', trigger: 110, target: 120, invalidation: 90, createdAt: 1000 * HOUR, status: 'waiting' };

describe('gradeFromStart', () => {
  const at = (n: number, close: number) => c((1000 + n) * HOUR, close);

  it('pages forward from the call, however old it is', async () => {
    const asked: number[] = [];
    const pages = [[at(0, 100), at(1, 111)], [at(2, 121)]];
    const status = await gradeFromStart(call, { pages: 10 }, 5000 * HOUR, async (_m, _tf, from) => {
      asked.push(from);
      return { candles: pages[asked.length - 1] ?? [], next: (1000 + asked.length * 2) * HOUR };
    });
    expect(status).toBe('target hit');
    expect(asked[0]).toBe(call.createdAt);
    expect(asked).toHaveLength(2);
  });

  it('ignores a candle that has not closed', async () => {
    const status = await gradeFromStart(call, { pages: 1 }, 1001 * HOUR + 60, async () => ({ candles: [at(0, 100), at(1, 121)], next: Infinity }));
    expect(status).toBe('waiting');
  });

  it('leaves a call unchanged when the budget is spent', async () => {
    expect(await gradeFromStart(call, { pages: 0 })).toBe('waiting');
  });
});

describe('parseCalls', () => {
  it('accepts a real call and rejects bad input', () => {
    expect(parseCalls({ calls: [call] })).toHaveLength(1);
    expect(parseCalls({ calls: [{ ...call, trigger: -1 }] })).toBeNull();
    expect(parseCalls({ calls: Array(21).fill(call) })).toBeNull();
    expect(parseCalls(null)).toBeNull();
  });
});

describe('guard with Redis', () => {
  const request = () => new Request('http://x', { headers: { 'x-forwarded-for': '1.2.3.4' } });
  async function withRedis(reply: () => Promise<Response>, run: () => Promise<void>) {
    const real = globalThis.fetch;
    process.env.UPSTASH_REDIS_REST_URL = 'http://redis.test';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'token';
    globalThis.fetch = reply as typeof fetch;
    try {
      await run();
    } finally {
      globalThis.fetch = real;
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
    }
  }
  const code = async () => guard(request()).then(() => 'ok', (e) => e.code);

  it('allows, limits by address and limits by day', async () => {
    for (const [result, expected] of [[0, 'ok'], [1, 'rate-limit'], [2, 'daily-limit']] as const)
      await withRedis(async () => Response.json({ result }), async () => expect(await code()).toBe(expected));
  });

  it('fails closed when Redis is down', async () => {
    await withRedis(async () => { throw new Error('down'); }, async () => expect(await code()).toBe('limiter-down'));
    await withRedis(async () => new Response('', { status: 500 }), async () => expect(await code()).toBe('limiter-down'));
  });
});

describe('batchQuotes', () => {
  it('returns partial results and marks chart-only markets', async () => {
    const out = await batchQuotes(['BTC-USD', 'AAPL', '!!'], async (m) => {
      if (m.symbol === 'AAPL') throw new Error('no key');
      return { price: 1, changePct: 0, source: 'test', time: 1 };
    }, false);
    expect('price' in out['BTC-USD']).toBe(true);
    expect('error' in out['AAPL']).toBe(true);
    expect(out['AAPL'].chartOnly).toBe(true);
    expect('error' in out['!!']).toBe(true);
  });
});

describe('live feed', () => {
  it('backs off up to 30 seconds', () => {
    expect([0, 1, 2, 10].map(backoff)).toEqual([1000, 2000, 4000, 30000]);
  });

  it('reads tickers only', () => {
    expect(parseTick('{"type":"ticker","product_id":"BTC-USD","price":"5","time":"1970-01-01T00:00:10Z"}')).toEqual({ symbol: 'BTC-USD', price: 5, time: 10 });
    expect(parseTick('{"type":"heartbeat"}')).toBeNull();
    expect(parseTick('nonsense')).toBeNull();
  });

  it('reports offline when the socket closes and stops cleanly', () => {
    const seen: LiveStatus[] = [];
    const socket: any = { send() {}, close() {} };
    const feed = createFeed({ symbols: ['BTC-USD'], onTick() {}, onStatus: (s) => seen.push(s), connect: () => socket });
    feed.start();
    socket.onclose();
    feed.stop();
    expect(seen).toEqual(['connecting', 'offline']);
  });
});

describe('migrate', () => {
  const memory = (seed: Record<string, string>) => {
    const data = { ...seed };
    return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
  };

  it('keeps every entry, reopens ungradable calls and backs up', () => {
    const calls = JSON.stringify([{ id: 'a', status: 'too old to grade' }, { id: 'b', status: 'invalidated' }]);
    const trades = JSON.stringify([{ id: 't' }]);
    const store = memory({ 't4l.calls': calls, 't4l.trades': trades });
    migrate(store);
    migrate(store);
    expect(JSON.parse(store.data['t4l.calls'])).toEqual([{ id: 'a', status: 'waiting' }, { id: 'b', status: 'invalidated' }]);
    expect(store.data['t4l.trades']).toBe(trades);
    expect(store.data['t4l.backup.t4l.calls']).toBe(calls);
  });

  it('preserves unreadable data', () => {
    const store = memory({ 't4l.trades': '{broken' });
    migrate(store);
    expect(store.data['t4l.backup.t4l.trades']).toBe('{broken');
  });
});

describe('security headers', () => {
  it('allows the TradingView embed and the price stream, and no eval in production', () => {
    const csp = securityHeaders()[0].value;
    expect(csp).toContain('https://s3.tradingview.com');
    expect(csp).toContain('https://www.tradingview-widget.com');
    expect(csp).toContain('wss://ws-feed.exchange.coinbase.com');
    expect(csp.includes('unsafe-eval')).toBe(false);
  });
});
