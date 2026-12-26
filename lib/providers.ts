// Server-only: the AI router. It prefers healthy providers, starts a second one when the first is slow,
// respects Retry-After, and keeps each provider's last latency and failure for /api/health.
import { DataError } from './data';

export type Ask = { system: string; prompt: string; image?: { mime: string; base64: string }; plain?: boolean };
export type Provider = {
  name: string;
  model: string;
  /** False when the model cannot read images. */
  vision?: boolean;
  run: (ask: Ask, signal?: AbortSignal) => Promise<string>;
  stream?: (ask: Ask, signal?: AbortSignal) => AsyncGenerator<string>;
};
export type Health = { cooldownUntil: number; latencyMs: number | null; lastError: string | null; failures: number };

export const HEDGE_MS = 4000;
export const DEADLINE_MS = 9000;
export const IMAGE_DEADLINE_MS = 20000;

export class ProviderError extends Error {
  constructor(message: string, public status = 0, public retryAfter: number | null = null) {
    super(message);
  }
}

/** "Groq · gpt-oss" and "Groq" are two models from one company, so they never count as two opinions. */
export const vendorOf = (name: string) => name.split(' · ')[0];

/** Retry-After is either a number of seconds or an HTTP date. */
export function retryAfterSeconds(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds);
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, (at - now) / 1000);
}

/**
 * Turns a provider's error body into a short reason that is safe to show. The body itself can name
 * the account, so it is never passed on.
 */
export function reasonFor(status: number, body: string): string {
  const text = body.toLowerCase();
  if (status === 401 || status === 403) return 'key refused';
  if (status === 402 || /insufficient_quota|exceeded your current quota|credit balance|billing/.test(text)) return 'no quota or credit left';
  if (status === 404) return 'model not found';
  if (status === 413 || /request too large|context_length/.test(text)) return 'request too large';
  if (status === 429) {
    if (/per day|perday|\brpd\b|\btpd\b|daily/.test(text)) return 'daily limit used up';
    if (/per minute|perminute|\brpm\b|\btpm\b/.test(text)) return 'per-minute limit reached';
    if (/upstream/.test(text)) return 'busy upstream';
    return 'rate limited';
  }
  if (status === 503 || status === 529 || /overloaded|high demand/.test(text)) return 'overloaded';
  if (status === 400) return 'request rejected';
  return `status ${status}`;
}

async function open(url: string, headers: Record<string, string>, body: unknown, signal?: AbortSignal): Promise<Response> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal,
  });
  if (res.ok) return res;
  const text = await res.text().catch(() => '');
  throw new ProviderError(reasonFor(res.status, text.slice(0, 4000)), res.status, retryAfterSeconds(res.headers.get('retry-after')));
}

/** Yields each JSON event of a server-sent event stream, whatever way the bytes are split. */
export async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<any> {
  const decoder = new TextDecoder();
  const reader = body.getReader();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    buffer += done ? `${decoder.decode()}\n` : decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : '';
      if (data && data !== '[DONE]') yield JSON.parse(data);
    }
    if (done) return;
  }
}

const geminiText = (body: any): string =>
  body.candidates?.[0]?.content?.parts?.map((p: any) => (p.thought ? '' : (p.text ?? ''))).join('') ?? '';

function gemini(key: string, model: string): Provider {
  const send = ({ system, prompt, image, plain }: Ask, action: string, signal?: AbortSignal) => {
    const parts: object[] = [{ text: prompt }];
    if (image) parts.push({ inlineData: { mimeType: image.mime, data: image.base64 } });
    // Gemini 3 models think at "medium" by default, which is too slow for a page that is waiting.
    const thinking = model.startsWith('gemini-3') ? { thinkingConfig: { thinkingLevel: 'low' } } : {};
    return open(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:${action}`,
      { 'x-goog-api-key': key },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { ...(plain ? {} : { responseMimeType: 'application/json' }), ...thinking },
      },
      signal,
    );
  };
  return {
    name: 'Gemini',
    model,
    run: async (ask, signal) => geminiText(await (await send(ask, 'generateContent', signal)).json()),
    async *stream(ask, signal) {
      const res = await send(ask, 'streamGenerateContent?alt=sse', signal);
      for await (const event of events(res.body!)) {
        const text = geminiText(event);
        if (text) yield text;
      }
    },
  };
}

function openaiStyle(name: string, url: string, key: string, model: string, extra: object = {}, vision = true): Provider {
  const send = ({ system, prompt, image }: Ask, more: object, signal?: AbortSignal) => {
    const content = image
      ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.base64}` } }]
      : prompt;
    return open(url, { Authorization: `Bearer ${key}` }, {
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content }],
      ...extra,
      ...more,
    }, signal);
  };
  return {
    name,
    model,
    vision,
    async run(ask, signal) {
      const body = await (await send(ask, {}, signal)).json();
      return body.choices?.[0]?.message?.content ?? '';
    },
    async *stream(ask, signal) {
      const res = await send(ask, { stream: true }, signal);
      for await (const event of events(res.body!)) {
        // OpenRouter and Groq can report a failure inside a stream that began with status 200.
        if (event.error) throw new ProviderError(reasonFor(Number(event.error.code) || 0, JSON.stringify(event.error)), Number(event.error.code) || 0);
        const text = event.choices?.[0]?.delta?.content;
        if (text) yield text;
      }
    },
  };
}

type Env = Record<string, string | undefined>;

export function providers(env: Env = process.env): Provider[] {
  const list: Provider[] = [];
  if (env.GEMINI_API_KEY) list.push(gemini(env.GEMINI_API_KEY, env.GEMINI_MODEL || 'gemini-3.8-flash'));
  if (env.GROQ_API_KEY) {
    const url = 'https://api.groq.com/openai/v1/chat/completions';
    // Each Groq model has its own daily quota, so the text model goes first and spares the vision one.
    if (!env.GROQ_MODEL)
      list.push(openaiStyle('Groq · gpt-oss', url, env.GROQ_API_KEY, 'openai/gpt-oss-120b', { reasoning_effort: 'low', max_completion_tokens: 2500 }, false));
    const model = env.GROQ_MODEL || 'qwen/qwen3.8-27b';
    // Reasoning counts against Groq's allowance, and this model refuses to plan past 1,000 output tokens a minute.
    const extra = model.startsWith('qwen/') ? { reasoning_effort: 'none', max_completion_tokens: 950 } : {};
    list.push(openaiStyle('Groq', url, env.GROQ_API_KEY, model, extra));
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
  const lasting = e instanceof ProviderError && /daily limit|no quota/.test(e.message);
  if (status === 429) return Math.max((e as ProviderError).retryAfter ?? 60, lasting ? 600 : 0) * 1000;
  // A bad key or a retired model will not fix itself in a few seconds.
  if (status === 401 || status === 402 || status === 403 || status === 404) return 10 * 60 * 1000;
  if (status === 503) return 60 * 1000;
  return 20 * 1000;
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'failed');

export function markFailed(name: string, e: unknown): string {
  const h = healthOf(name);
  Object.assign(h, { cooldownUntil: Date.now() + cooldownMs(e), lastError: messageOf(e), failures: h.failures + 1 });
  return `${name}: ${messageOf(e)}`;
}
export function markGood(name: string, latencyMs: number) {
  Object.assign(healthOf(name), { cooldownUntil: 0, latencyMs, lastError: null, failures: 0 });
}

const noProvider = () => new DataError('No AI provider is configured. Set GEMINI_API_KEY or GROQ_API_KEY.', 503, 'needs-key');
const allFailed = (failures: string[]) => {
  console.error('AI providers failed', failures);
  return new DataError(`The AI providers could not answer (${failures.join('; ')}). Try again shortly.`);
};

/** Healthy providers in order. When every one is cooling down, only the soonest to recover. */
function queueFor(ask: Ask, list: Provider[], exclude: string[]): Provider[] {
  const barred = exclude.map(vendorOf);
  const all = list.filter((p) => !barred.includes(vendorOf(p.name)) && !(ask.image && p.vision === false));
  const healthy = all.filter((p) => healthOf(p.name).cooldownUntil <= Date.now());
  return healthy.length ? healthy : [...all].sort((a, b) => healthOf(a.name).cooldownUntil - healthOf(b.name).cooldownUntil).slice(0, 1);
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
  const queue = queueFor(ask, options.list ?? providers(), exclude);
  if (queue.length === 0) return Promise.reject(noProvider());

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
      reject(allFailed(failures));
    };
    const limit = setTimeout(() => {
      // Everything still running has taken too long.
      for (const p of queue.slice(0, next)) {
        if (!failures.some((f) => f.startsWith(`${p.name}:`))) failures.push(markFailed(p.name, new Error('timed out')));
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
            markGood(provider.name, Date.now() - began);
            running.delete(controller);
            finish();
            resolve(answer);
          },
          (e) => {
            running.delete(controller);
            if (done) return;
            failures.push(markFailed(provider.name, e));
            if (next < queue.length) start();
            else if (running.size === 0) fail();
          },
        );
    };
    start();
  });
}

export type Streamed = { provider: string; model: string; text: AsyncGenerator<string> };
export type StreamOptions = { list?: Provider[]; prefer?: string; firstTokenMs?: number; signal?: AbortSignal };

/**
 * Opens a plain-text stream. A provider that fails or stays silent before its first word is replaced;
 * after the first word there is no switching, because half an answer cannot be handed over.
 */
export async function openStream(ask: Ask, options: StreamOptions = {}): Promise<Streamed> {
  const { prefer, firstTokenMs = 5000, signal } = options;
  const queue = queueFor(ask, options.list ?? providers(), []).filter((p) => p.stream);
  queue.sort((a, b) => Number(b.name === prefer) - Number(a.name === prefer));
  if (!queue.length) throw noProvider();
  const failures: string[] = [];
  for (const [i, provider] of queue.entries()) {
    if (signal?.aborted) break;
    const controller = new AbortController();
    const stop = () => controller.abort();
    signal?.addEventListener('abort', stop, { once: true });
    const began = Date.now();
    const text = provider.stream!({ ...ask, plain: true }, controller.signal);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const first = await Promise.race([
        text.next(),
        new Promise<never>((_, no) => {
          // The last one left gets longer, since there is nobody to replace it.
          timer = setTimeout(() => no(new Error('timed out')), i === queue.length - 1 ? firstTokenMs * 3 : firstTokenMs);
        }),
      ]);
      if (first.done) throw new Error('empty reply');
      markGood(provider.name, Date.now() - began);
      return {
        provider: provider.name,
        model: provider.model,
        text: (async function* () {
          yield first.value;
          yield* text;
        })(),
      };
    } catch (e) {
      stop();
      if (!signal?.aborted) failures.push(markFailed(provider.name, e));
    } finally {
      clearTimeout(timer);
    }
  }
  throw allFailed(failures);
}

export const askModel = (ask: Ask) => route(ask);
