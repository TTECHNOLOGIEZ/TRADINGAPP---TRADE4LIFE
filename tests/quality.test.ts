import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/analyze/route';
import { adx, bandPosition, relativeVolume } from '@/lib/depth';
import type { Candle } from '@/lib/indicators';
import type { Call } from '@/lib/practice';
import { askModel, trimNumbers } from '@/lib/providers';
import { averageR, planQuality, qualityWarning } from '@/lib/quality';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const flat = (n: number): Candle[] => Array.from({ length: n }, (_, i) => ({ time: i, open: 100, high: 101, low: 99, close: 100, volume: 10 }));

describe('plan quality', () => {
  it('flags the live read that risked 1,325 to make 426', () => {
    const q = planQuality({ trigger: 49500, target: 49926.29, invalidation: 48174.48 });
    expect(q!.rewardRisk).toBeCloseTo(0.3216, 3);
    expect(qualityWarning(q)).toMatch(/more than 76%/);
  });
  it('accepts a fair plan and ignores missing levels', () => {
    expect(qualityWarning(planQuality({ trigger: 100, target: 120, invalidation: 90 }))).toBeNull();
    expect(planQuality({ trigger: null, target: 1, invalidation: 2 })).toBeNull();
  });
  it('averages graded calls in units of risk', () => {
    const call = (status: Call['status']) => ({ trigger: 100, target: 120, invalidation: 90, status }) as Call;
    expect(averageR([call('target hit'), call('invalidated'), call('open')])).toBeCloseTo(0.5);
    expect(averageR([call('open')])).toBeNull();
  });
});

describe('depth', () => {
  it('scores a steady climb as a strong trend and a flat market as none', () => {
    const climb = flat(60).map((c, i) => ({ ...c, high: 101 + i, low: 99 + i, close: 100 + i }));
    expect(adx(climb)).toBeCloseTo(100);
    expect(adx(flat(60))).toBe(0);
    expect(adx(flat(10))).toBeNull();
  });
  it('centres a flat price and ignores the unfinished candle volume', () => {
    expect(bandPosition(Array(20).fill(5))).toBe(50);
    const c = flat(30);
    c[28].volume = 30;
    c[29].volume = 9999;
    expect(relativeVolume(c)).toBeCloseTo(3);
  });
});

describe('providers', () => {
  const good = { choices: [{ message: { content: '{"ok":1}' } }] };
  it('retries a briefly overloaded provider but not one out of quota', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'k');
    vi.stubEnv('GROQ_API_KEY', 'k');
    let gemini = 0;
    let groq = 0;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('googleapis'))
        return ++gemini === 1 ? new Response('', { status: 503 }) : Response.json({ candidates: [{ content: { parts: [{ text: '{"ok":1}' }] } }] });
      groq++;
      return Response.json({ error: { code: 'rate_limit_exceeded' } }, { status: 429 });
    }));
    expect(await askModel({ system: '', prompt: '' }, { retryDelayMs: 0 })).toMatchObject({ provider: 'Gemini', failed: ['Gemini', 'Groq'] });
    expect([gemini, groq]).toEqual([2, 1]);
  });
  it('moves on when a reply is unusable', async () => {
    vi.stubEnv('GROQ_API_KEY', 'k');
    vi.stubEnv('OPENROUTER_API_KEY', 'k');
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.includes('groq') ? Response.json({ choices: [{ message: { content: 'sorry' } }] }) : Response.json(good))));
    expect((await askModel({ system: '', prompt: '' })).provider).toBe('OpenRouter');
  });
  it('shortens long decimals only', () => {
    expect(trimNumbers('62.73705711636994 49500 1.25')).toBe('62.73706 49500 1.25');
  });
});

describe('POST /api/analyze when every AI is down', () => {
  it('still returns a labelled rules-based read without levels', async () => {
    vi.stubEnv('GROQ_API_KEY', 'k');
    const rows = Array.from({ length: 80 }, (_, i) => [i * 3600, 99 + i, 101 + i, 100 + i, 100 + i, 1]);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.includes('coinbase') ? Response.json(rows) : new Response('', { status: 429 }))));
    const res = await POST(new Request('http://t', { method: 'POST', body: JSON.stringify({ symbol: 'BTC' }), headers: { 'x-forwarded-for': '7.7.7.7' } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ruleBased: true, quality: null, analysis: { bias: 'bullish', confidence: 'low', target: null } });
  });
});
