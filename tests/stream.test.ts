import { beforeEach, describe, expect, it } from 'vitest';
import { ProviderError, events, healthOf, openStream, providers, reasonFor, resetHealth, route, type Provider } from '@/lib/providers';

const ask = { system: 's', prompt: 'p' };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const speaker = (name: string, words: string[], delay = 0, extra: Partial<Provider> = {}): Provider => ({
  name,
  model: name,
  run: async () => `{"from":"${name}"}`,
  async *stream() {
    await wait(delay);
    yield* words;
  },
  ...extra,
});
const broken = (name: string, status: number, reason: string): Provider => ({
  name,
  model: name,
  run: async () => Promise.reject(new ProviderError(reason, status)),
  async *stream() {
    throw new ProviderError(reason, status);
  },
});
const all = async (text: AsyncGenerator<string>) => {
  let out = '';
  for await (const t of text) out += t;
  return out;
};

beforeEach(resetHealth);

describe('reasonFor', () => {
  it('separates the kinds of 429', () => {
    expect(reasonFor(429, '{"error":{"code":"insufficient_quota"}}')).toBe('no quota or credit left');
    expect(reasonFor(429, 'Rate limit reached for model in organization org_abc on requests per day (RPD)')).toBe('daily limit used up');
    expect(reasonFor(429, 'tokens per minute (TPM)')).toBe('per-minute limit reached');
    expect(reasonFor(429, '')).toBe('rate limited');
  });
  it('never passes on the account named in the body', () => {
    expect(reasonFor(429, 'organization org_secret per day')).not.toContain('org_');
    expect(reasonFor(418, 'key sk-secret')).toBe('status 418');
  });
});

describe('events', () => {
  it('survives an event split across chunks, and ignores the end marker', async () => {
    const bytes = new TextEncoder().encode('data: {"a":"é"}\n\ndata: [DONE]\n\ndata: {"b":2}');
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const b of bytes) c.enqueue(new Uint8Array([b]));
        c.close();
      },
    });
    const seen = [];
    for await (const e of events(body)) seen.push(e);
    expect(seen).toEqual([{ a: 'é' }, { b: 2 }]);
  });
});

describe('openStream', () => {
  it('streams every word from the first healthy provider', async () => {
    const s = await openStream(ask, { list: [speaker('A', ['one ', 'two'])] });
    expect([s.provider, await all(s.text)]).toEqual(['A', 'one two']);
  });
  it('moves on from a failure, a silent provider and an empty reply', async () => {
    const list = [broken('A', 503, 'overloaded'), speaker('B', ['late'], 200), speaker('C', []), speaker('D', ['hi'])];
    const s = await openStream(ask, { list, firstTokenMs: 20 });
    expect(s.provider).toBe('D');
    expect(healthOf('A').lastError).toBe('overloaded');
    expect(healthOf('B').lastError).toBe('timed out');
  });
  it('honours the chosen model, and names every reason when all fail', async () => {
    expect((await openStream(ask, { list: [speaker('A', ['a']), speaker('B', ['b'])], prefer: 'B' })).provider).toBe('B');
    await expect(openStream(ask, { list: [broken('X', 429, 'daily limit used up'), broken('Y', 401, 'key refused')] })).rejects.toThrow('X: daily limit used up; Y: key refused');
  });
});

describe('provider choice', () => {
  it('does not count two models from one company as a second opinion', async () => {
    const list = [speaker('Groq', []), speaker('Groq · gpt-oss', []), speaker('OpenAI', [])];
    expect((await route(ask, { list, exclude: ['Groq · gpt-oss'] })).provider).toBe('OpenAI');
  });
  it('never sends an image to a text-only model', async () => {
    const list = [speaker('A', [], 0, { vision: false }), speaker('B', [])];
    expect((await route({ ...ask, image: { mime: 'image/png', base64: 'x' } }, { list })).provider).toBe('B');
  });
  it('adds the second Groq model only when none was chosen', () => {
    expect(providers({ GROQ_API_KEY: 'k' }).map((p) => p.name)).toEqual(['Groq · gpt-oss', 'Groq']);
    expect(providers({ GROQ_API_KEY: 'k', GROQ_MODEL: 'x' }).map((p) => p.model)).toEqual(['x']);
  });
});
