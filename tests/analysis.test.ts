import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/analyze/route';
import { toAnalysis } from '@/lib/analysis';
import { guard } from '@/lib/guard';
import { parseJson } from '@/lib/providers';

const raw = { summary: 'x', bias: 'bullish', confidence: 'high', trigger: 101, target: 110, invalidation: 95 };
const post = (body: unknown, ip: string) =>
  POST(new Request('http://t/api/analyze', { method: 'POST', body: JSON.stringify(body), headers: { 'x-forwarded-for': ip } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('model output', () => {
  it('keeps coherent levels', () => {
    expect(toAnalysis(raw, 100)).toMatchObject({ trigger: 101, target: 110, invalidation: 95 });
  });
  it('drops contradictory or implausible levels', () => {
    expect(toAnalysis({ ...raw, bias: 'bearish' }, 100).target).toBeNull();
    expect(toAnalysis({ ...raw, target: 9000 }, 100).target).toBeNull();
  });
  it('rejects an empty reply and ignores reasoning text', () => {
    expect(() => toAnalysis({}, 100)).toThrow();
    expect(parseJson('<think>{no}</think>```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });
});

describe('guard', () => {
  it('limits one address', async () => {
    const req = new Request('http://t', { headers: { 'x-forwarded-for': '9.9.9.9' } });
    for (let i = 0; i < 8; i++) await guard(req);
    await expect(guard(req)).rejects.toThrow(/Too many/);
  });
  it('requires the access code when set', async () => {
    vi.stubEnv('SITE_ACCESS_CODE', 'letmein');
    await expect(guard(new Request('http://t'))).rejects.toThrow(/access code/);
  });
});

describe('POST /api/analyze', () => {
  it('rejects non-images and unknown symbols', async () => {
    expect((await post({ image: 'data:text/html;base64,AAAA' }, '1.1.1.1')).status).toBe(400);
    expect((await post({ symbol: '???' }, '1.1.1.1')).status).toBe(400);
  });
  it('falls back to the next provider and grounds the read in candles', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test');
    vi.stubEnv('GROQ_API_KEY', 'test');
    const rows = Array.from({ length: 60 }, (_, i) => [i * 3600, 99, 101, 100, 100, 1]);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('coinbase')) return Response.json(rows);
      if (url.includes('googleapis')) return new Response('', { status: 429 });
      return Response.json({ choices: [{ message: { content: JSON.stringify(raw) } }] });
    }));
    const res = await post({ symbol: 'BTC', tf: '1h' }, '2.2.2.2');
    expect(res.status).toBe(200);
    // The two Groq models are one company, so this is still a single opinion.
    expect(await res.json()).toMatchObject({ provider: 'Groq · gpt-oss; one model only', market: 'BTC-USD', price: 100, analysis: { target: 110 } });
  });
});
