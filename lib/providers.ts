// Server-only: the AI router. It prefers healthy providers, starts a second one when the first is slow,
// respects Retry-After, and keeps each provider's last latency and failure for /api/health.
import { DataError } from './data';

export type Ask = { system: string; prompt: string; image?: { mime: string; base64: string } };
export type Provider = { name: string; model: string; run: (ask: Ask, signal?: AbortSignal) => Promise<string> };
export type Health = { cooldownUntil: number; latencyMs: number | null; lastError: string | null; failures: number };

export const HEDGE_MS = 4000;
export const DEADLINE_MS = 9000;
export const IMAGE_DEADLINE_MS = 20000;

export class ProviderError extends Error {
  constructor(message: string, public status = 0, public retryAfter: number | null = null) {
    super(message);
  }
}

/** Retry-After is either a number of seconds or an HTTP date. */
export function retryAfterSeconds(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds);
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, (at - now) / 1000);
}

async function post(url: string, headers: Record<string, string>, body: unknown, signal?: AbortSignal): Promise<any> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new ProviderError(`status ${res.status}`, res.status, retryAfterSeconds(res.headers.get('retry-after')));
  return res.json();
}

const gemini = (key: string, model: string): Provider => ({
  name: 'Gemini',
  model,
  async run({ system, prompt, image }, signal) {
    const parts: object[] = [{ text: prompt }];
    if (image) parts.push({ inlineData: { mimeType: image.mime, data: image.base64 } });
    // Gemini 3 models think at "medium" by default, which is too slow for a page that is waiting.
    const thinking = model.startsWith('gemini-3') ? { thinkingConfig: { thinkingLevel: 'low' } } : {};
    const body = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { 'x-goog-api-key': key },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { responseMimeType: 'application/json', ...thinking },
      },
      signal,
    );
    return body.candidates?.[0]?.content?.parts?.map((p: any) => (p.thought ? '' : (p.text ?? ''))).join('') ?? '';
  },
});

const openaiStyle = (name: string, url: string, key: string, model: string, extra: object = {}): Provider => ({
  name,
  model,
  async run({ system, prompt, image }, signal) {
    const content = image
      ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.base64}` } }]
      : prompt;
    const body = await post(url, { Authorization: `Bearer ${key}` }, {
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content }],
      ...extra,
    }, signal);
    return body.choices?.[0]?.message?.content ?? '';
  },
});

type Env = Record<string, string | undefined>;

export function providers(env: Env = process.env): Provider[] {
  const list: Provider[] = [];
  if (env.GEMINI_API_KEY) list.push(gemini(env.GEMINI_API_KEY, env.GEMINI_MODEL || 'gemini-3.8-flash'));
  if (env.GROQ_API_KEY) {
    const model = env.GROQ_MODEL || 'qwen/qwen3.8-27b';
    // Reasoning tokens count against Groq's small per-minute allowance.
    const extra = model.startsWith('qwen/') ? { reasoning_effort: 'none' } : {};
    list.push(openaiStyle('Groq', 'https://api.groq.com/openai/v1/chat/completions', env.GROQ_API_KEY, model, extra));
  }
  if (env.OPENAI_API_KEY && env.OPENAI_MODEL)
    list.push(openaiStyle('OpenAI', 'https://api.openai.com/v1/chat/completions', env.OPENAI_API_KEY, env.OPENAI_MODEL));
  if (env.OPENROUTER_API_KEY && env.OPENROUTER_MODEL)
    list.push(openaiStyle('OpenRouter', 'https://openrouter.ai/api/v1/chat/completions', env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL));
  return list;
}

// Per server instance. It only steers which provider goes first, so losing it is harmless.
const health = new Map<string, Health>();

export function healthOf(name: string): Health {
  let h = health.get(name);
  if (!h) health.set(name, (h = { cooldownUntil: 0, latencyMs: null, lastError: null, failures: 0 }));
  return h;
}
export const resetHealth = () => health.clear();

function cooldownMs(e: unknown): number {
  const status = e instanceof ProviderError ? e.status : 0;
  if (status === 429) return ((e as ProviderError).retryAfter ?? 60) * 1000;
  // A bad key or a retired model will not fix itself in a few seconds.
  if (status === 401 || status === 403 || status === 404) return 10 * 60 * 1000;
  return 20 * 1000;
}

export function parseJson(text: string): any {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON in reply');
  return JSON.parse(clean.slice(start, end + 1));
}

export type Answer = { json: any; provider: string; model: string };
export type RouteOptions = { list?: Provider[]; hedgeMs?: number; deadlineMs?: number; exclude?: string[] };

/**
 * First good JSON answer wins. The next provider starts when the current one fails or has said nothing
 * for `hedgeMs`. Cooling providers are tried only when nothing healthy is left.
 */
export function route(ask: Ask, options: RouteOptions = {}): Promise<Answer> {
  const { hedgeMs = HEDGE_MS, deadlineMs = ask.image ? IMAGE_DEADLINE_MS : DEADLINE_MS, exclude = [] } = options;
  const all = (options.list ?? providers()).filter((p) => !exclude.includes(p.name));
  if (all.length === 0) return Promise.reject(new DataError('No AI provider is configured. Set GEMINI_API_KEY or GROQ_API_KEY.', 503, 'needs-key'));
  const now = Date.now();
  const healthy = all.filter((p) => healthOf(p.name).cooldownUntil <= now);
  const queue = healthy.length ? healthy : [...all].sort((a, b) => healthOf(a.name).cooldownUntil - healthOf(b.name).cooldownUntil).slice(0, 1);

  return new Promise<Answer>((resolve, reject) => {
    const failures: string[] = [];
    const running = new Set<AbortController>();
    let next = 0;
    let done = false;
    let hedge: ReturnType<typeof setTimeout> | undefined;

    const finish = () => {
      done = true;
      clearTimeout(hedge);
      clearTimeout(limit);
      for (const c of running) c.abort();
    };
    const fail = () => {
      finish();
      console.error('AI providers failed', failures);
      reject(new DataError(`The AI providers could not answer (${failures.join('; ')}). Try again shortly.`));
    };
    const limit = setTimeout(() => {
      // Everything still running has taken too long.
      for (const p of queue.slice(0, next)) {
        if (!failures.some((f) => f.startsWith(`${p.name}:`))) {
          failures.push(`${p.name}: timed out`);
          Object.assign(healthOf(p.name), { cooldownUntil: Date.now() + 20000, lastError: 'timed out' });
        }
      }
      fail();
    }, deadlineMs);

    const start = () => {
      clearTimeout(hedge);
      if (done || next >= queue.length) return;
      const provider = queue[next++];
      const controller = new AbortController();
      running.add(controller);
      const began = Date.now();
      if (next < queue.length) hedge = setTimeout(start, hedgeMs);
      provider
        .run(ask, controller.signal)
        .then((text) => ({ json: parseJson(text), provider: provider.name, model: provider.model }))
        .then(
          (answer) => {
            if (done) return;
            Object.assign(healthOf(provider.name), { cooldownUntil: 0, latencyMs: Date.now() - began, lastError: null, failures: 0 });
            running.delete(controller);
            finish();
            resolve(answer);
          },
          (e) => {
            running.delete(controller);
            if (done) return;
            const message = e instanceof Error ? e.message : 'failed';
            const h = healthOf(provider.name);
            Object.assign(h, { cooldownUntil: Date.now() + cooldownMs(e), lastError: message, failures: h.failures + 1 });
            failures.push(`${provider.name}: ${message}`);
            if (next < queue.length) start();
            else if (running.size === 0) fail();
          },
        );
    };
    start();
  });
}

export const askModel = (ask: Ask) => route(ask);
