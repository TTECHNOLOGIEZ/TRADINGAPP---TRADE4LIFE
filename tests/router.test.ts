import { beforeEach, describe, expect, it } from 'vitest';
import { checkModels } from '@/lib/modelCheck';
import { ProviderError, healthOf, resetHealth, retryAfterSeconds, route, type Provider } from '@/lib/providers';
import { forgetReads, sharedRead } from '@/lib/reads';

const ask = { system: 's', prompt: 'p' };
const make = (name: string, run: Provider['run']): Provider => ({ name, model: `${name}-model`, run });
const good = (name: string, delay = 0) =>
  make(name, () => new Promise((r) => setTimeout(() => r(`{"from":"${name}"}`), delay)));
const bad = (name: string, status: number, retry: number | null = null) =>
  make(name, async () => {
    throw new ProviderError(`status ${status}`, status, retry);
  });

beforeEach(() => (resetHealth(), forgetReads()));

describe('route', () => {
  it('uses the first provider when it is quick', async () => {
    expect((await route(ask, { list: [good('A'), good('B')] })).provider).toBe('A');
  });
  it('starts a second when the first is silent, and takes whichever answers first', async () => {
    expect((await route(ask, { list: [good('A', 200), good('B')], hedgeMs: 20 })).provider).toBe('B');
  });
  it('moves on at once after a failure and cools the failed provider for Retry-After', async () => {
    const before = Date.now();
    expect((await route(ask, { list: [bad('A', 429, 120), good('B')] })).provider).toBe('B');
    expect(healthOf('A').cooldownUntil).toBeGreaterThanOrEqual(before + 120_000);
    let calls = 0;
    const a = make('A', async () => (calls++, '{}'));
    await route(ask, { list: [a, good('B')] });
    expect(calls).toBe(0);
  });
  it('still tries something when every provider is cooling', async () => {
    healthOf('A').cooldownUntil = Date.now() + 60_000;
    expect((await route(ask, { list: [good('A')] })).provider).toBe('A');
  });
  it('gives up at the deadline and names who was too slow', async () => {
    await expect(route(ask, { list: [good('A', 500)], deadlineMs: 30 })).rejects.toThrow('A: timed out');
  });
  it('never uses an excluded provider', async () => {
    await expect(route(ask, { list: [good('A')], exclude: ['A'] })).rejects.toMatchObject({ code: 'needs-key' });
  });
  it('reads Retry-After as seconds or a date', () => {
    expect(retryAfterSeconds('7')).toBe(7);
    expect(retryAfterSeconds(new Date(10_000).toUTCString(), 4000)).toBe(6);
    expect(retryAfterSeconds('soon')).toBeNull();
  });
});

describe('sharedRead', () => {
  it('makes a read once, however many ask, and never re-rolls it', async () => {
    let n = 0;
    const slow = () => new Promise<number>((r) => setTimeout(() => r(++n), 10));
    expect(await Promise.all([sharedRead('k', slow), sharedRead('k', slow)])).toEqual([1, 1]);
    expect(await sharedRead('k', slow)).toBe(1);
  });
  it('does not keep a failed read', async () => {
    await expect(sharedRead('f', async () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(await sharedRead('f', async () => 'ok')).toBe('ok');
  });
});

describe('checkModels', () => {
  const env = { GEMINI_API_KEY: 'k', GROQ_API_KEY: 'k', GROQ_MODEL: 'gone' };
  it('reports listed, missing and refused', async () => {
    const reply = async (url: string | URL | Request) =>
      String(url).includes('google') ? Response.json({ models: [{ name: 'models/gemini-3.8-flash' }] }) : Response.json({ data: [] });
    expect((await checkModels(env, reply as typeof fetch)).map((m) => m.status)).toEqual(['listed', 'missing']);
    const refused = async () => new Response('', { status: 401 });
    expect((await checkModels(env, refused as typeof fetch))[0].status).toBe('key refused');
  });
});
