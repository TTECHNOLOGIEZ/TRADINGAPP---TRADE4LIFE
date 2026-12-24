// Server-only. Tries each configured AI provider in turn.
import { DataError } from './data';

export type Ask = { system: string; prompt: string; image?: { mime: string; base64: string } };
type Provider = { name: string; run: (ask: Ask, timeoutMs: number) => Promise<string> };

class ProviderError extends Error {
  constructor(public status: number, reason: string) {
    super(`status ${status}${reason ? ` ${reason}` : ''}`);
  }
}

async function post(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<any> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    // Keep only a short machine code such as insufficient_quota: full messages can contain account details.
    const error = (await res.json().catch(() => null))?.error;
    const reason = String(error?.code ?? error?.status ?? error?.type ?? '');
    throw new ProviderError(res.status, /^[A-Za-z_]{3,40}$/.test(reason) ? reason : '');
  }
  return res.json();
}

const gemini = (key: string, model: string): Provider => ({
  name: 'Gemini',
  async run({ system, prompt, image }, timeoutMs) {
    const parts: object[] = [{ text: prompt }];
    if (image) parts.push({ inlineData: { mimeType: image.mime, data: image.base64 } });
    const body = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { 'x-goog-api-key': key },
      { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json' } },
      timeoutMs,
    );
    return body.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
  },
});

const openaiStyle = (name: string, url: string, key: string, model: string): Provider => ({
  name,
  async run({ system, prompt, image }, timeoutMs) {
    const content = image
      ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.base64}` } }]
      : prompt;
    const body = await post(url, { Authorization: `Bearer ${key}` }, {
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content }],
    }, timeoutMs);
    return body.choices?.[0]?.message?.content ?? '';
  },
});

export function providers(env: Record<string, string | undefined> = process.env): Provider[] {
  const list: Provider[] = [];
  if (env.GEMINI_API_KEY) list.push(gemini(env.GEMINI_API_KEY, env.GEMINI_MODEL || 'gemini-3.8-flash'));
  if (env.GROQ_API_KEY)
    list.push(openaiStyle('Groq', 'https://api.groq.com/openai/v1/chat/completions', env.GROQ_API_KEY, env.GROQ_MODEL || 'qwen/qwen3.8-27b'));
  if (env.OPENAI_API_KEY && env.OPENAI_MODEL)
    list.push(openaiStyle('OpenAI', 'https://api.openai.com/v1/chat/completions', env.OPENAI_API_KEY, env.OPENAI_MODEL));
  if (env.OPENROUTER_API_KEY)
    list.push(openaiStyle('OpenRouter', 'https://openrouter.ai/api/v1/chat/completions', env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL || 'openrouter/free'));
  return list;
}

export function parseJson(text: string): any {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON in reply');
  return JSON.parse(clean.slice(start, end + 1));
}

/** Long decimals cost tokens and add nothing: seven significant figures is plenty. */
export const trimNumbers = (text: string) => text.replace(/-?\d+\.\d{3,}/g, (m) => String(Number(Number(m).toPrecision(7))));

type Options<T> = { exclude?: string[]; budgetMs?: number; parse?: (json: any) => T; retryDelayMs?: number };

/**
 * Tries providers in order, then gives those that were briefly overloaded one more chance.
 * A reply that `parse` rejects counts as a failure, so the next provider gets a turn.
 */
export async function askModel<T = any>(ask: Ask, options: Options<T> = {}): Promise<{ value: T; provider: string; failed: string[] }> {
  const { exclude = [], budgetMs = 40000, parse = (json) => json as T, retryDelayMs = 800 } = options;
  if (providers().length === 0) throw new DataError('No AI provider is configured. Set GEMINI_API_KEY or GROQ_API_KEY.', 503, 'needs-key');
  const deadline = Date.now() + budgetMs;
  const failures = new Map<string, string>();
  let queue = providers().filter((p) => !exclude.includes(p.name));

  for (let round = 0; round < 2 && queue.length > 0; round++) {
    if (round > 0) await new Promise((r) => setTimeout(r, retryDelayMs));
    const again: Provider[] = [];
    for (const p of queue) {
      const left = deadline - Date.now();
      if (left < 2000) break;
      try {
        const value = parse(parseJson(await p.run(ask, Math.min(20000, left))));
        return { value, provider: p.name, failed: [...failures.keys()] };
      } catch (e) {
        failures.set(p.name, e instanceof Error ? e.message : 'failed');
        if (e instanceof ProviderError && [500, 502, 503, 529].includes(e.status)) again.push(p);
      }
    }
    queue = again;
  }
  const detail = [...failures].map(([name, why]) => `${name}: ${why}`).join('; ');
  console.error('AI providers failed:', detail || 'none left to try');
  throw new DataError(`The AI providers could not answer (${detail || 'none left to try'}). Try again shortly.`, 502, 'ai-unavailable');
}
