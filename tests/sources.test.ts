import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/analyze/route';
import { confluence, toFrame } from '@/lib/confluence';
import { snapshot } from '@/lib/indicators';
import { resolveMarket } from '@/lib/markets';
import { resetHealth } from '@/lib/providers';
import { forgetReads } from '@/lib/reads';
import { getCompany, quoteFor } from '@/lib/sources';

afterEach(() => {
  forgetReads();
  resetHealth();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const series = (step: number) =>
  snapshot(Array.from({ length: 80 }, (_, i) => {
    const p = 100 * (1 + step) ** i;
    return { time: i, open: p, high: p * 1.001, low: p * 0.999, close: p, volume: 1 };
  }))!;

describe('confluence', () => {
  const up = toFrame('1h', series(0.01));
  const down = toFrame('1d', series(-0.01));
  it('needs every timeframe to lean the same way', () => {
    expect(up.score).toBeGreaterThan(0);
    expect(down.score).toBeLessThan(0);
    expect(confluence([up, up]).label).toBe('aligned up');
    expect(confluence([up, down]).label).toBe('mixed');
    expect(confluence([up]).label).toBe('mixed');
  });
});

describe('sources', () => {
  it('uses the last two ECB rates for currencies', async () => {
    vi.stubEnv('TWELVEDATA_API_KEY', '');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ rates: { '2026-01-03': { USD: 1.1 }, '2026-01-02': { USD: 1 } } })));
    const q = await quoteFor(resolveMarket('EURUSD')!);
    expect(q.price).toBe(1.1);
    expect(q.changePct).toBeCloseTo(10);
  });
  it('keeps the company panel when secondary calls fail', async () => {
    vi.stubEnv('FINNHUB_API_KEY', 'test');
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      url.includes('profile2') ? Response.json({ name: 'Apple', currency: 'USD', marketCapitalization: 5 }) : new Response('', { status: 403 })));
    expect(await getCompany(resolveMarket('AAPL')!)).toMatchObject({ name: 'Apple', marketCapUsd: 5e6, pe: null, filings: [] });
  });
});

describe('second opinion', () => {
  const reply = (bias: string) => JSON.stringify({ summary: 'x', bias, confidence: 'high', trigger: 101, target: 110, invalidation: 95 });
  const run = async (other: string, symbol = 'BTC') => {
    vi.stubEnv('GEMINI_API_KEY', 'test');
    vi.stubEnv('GROQ_API_KEY', 'test');
    vi.stubEnv('FINNHUB_API_KEY', 'test');
    vi.stubEnv('TWELVEDATA_API_KEY', '');
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('coinbase')) return Response.json(Array.from({ length: 60 }, (_, i) => [i * 3600, 99, 101, 100, 100, 1]));
      if (url.includes('googleapis')) return Response.json({ candidates: [{ content: { parts: [{ text: reply('bullish') }] } }] });
      if (url.includes('groq')) return Response.json({ choices: [{ message: { content: reply(other) } }] });
      if (url.includes('/quote')) return Response.json({ c: 100, dp: 1 });
      return new Response('', { status: 403 });
    }));
    const res = await POST(new Request('http://t', { method: 'POST', body: JSON.stringify({ symbol }), headers: { 'x-forwarded-for': other + symbol } }));
    return res.json();
  };
  it('keeps confidence when both agree', async () => {
    expect(await run('bullish')).toMatchObject({ analysis: { confidence: 'high' }, warnings: [], provider: 'Gemini; Groq · gpt-oss independently agreed' });
  });
  it('lowers confidence and warns when they disagree', async () => {
    const r = await run('bearish');
    expect(r.analysis.confidence).toBe('low');
    expect(r.warnings[0]).toMatch(/Second opinion/);
  });
  it('reads a stock without candles but gives no levels', async () => {
    const r = await run('bullish', 'AAPL');
    expect(r).toMatchObject({ price: 100, timeframe: null, analysis: { target: null } });
  });
});
