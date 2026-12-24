// Server-only. Tries each configured AI provider in turn.
import { DataError } from './data';

export type Ask = { system: string; prompt: string; image?: { mime: string; base64: string } };
type Provider = { name: string; run: (ask: Ask) => Promise<string> };

const TIMEOUT = 15000;

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<any> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) throw new Error(`status ${res.status}`);
  return res.json();
}

const gemini = (key: string, model: string): Provider => ({
  name: 'Gemini',
  async run({ system, prompt, image }) {
    const parts: object[] = [{ text: prompt }];
    if (image) parts.push({ inlineData: { mimeType: image.mime, data: image.base64 } });
    const body = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      { 'x-goog-api-key': key },
      { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { responseMimeType: 'application/json' } },
    );
    return body.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
  },
});

const openaiStyle = (name: string, url: string, key: string, model: string): Provider => ({
  name,
  async run({ system, prompt, image }) {
    const content = image
      ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.base64}` } }]
      : prompt;
    const body = await post(url, { Authorization: `Bearer ${key}` }, {
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content }],
    });
    return body.choices?.[0]?.message?.content ?? '';
  },
});

export function providers(env: Record<string, string | undefined> = process.env): Provider[] {
  const list: Provider[] = [];
  if (env.GEMINI_API_KEY) list.push(gemini(env.GEMINI_API_KEY, env.GEMINI_MODEL || 'gemini-3.5-flash-lite'));
  if (env.GROQ_API_KEY)
    list.push(openaiStyle('Groq', 'https://api.groq.com/openai/v1/chat/completions', env.GROQ_API_KEY, env.GROQ_MODEL || 'qwen/qwen3.8-27b'));
  if (env.OPENAI_API_KEY && env.OPENAI_MODEL)
    list.push(openaiStyle('OpenAI', 'https://api.openai.com/v1/chat/completions', env.OPENAI_API_KEY, env.OPENAI_MODEL));
  if (env.OPENROUTER_API_KEY && env.OPENROUTER_MODEL)
    list.push(openaiStyle('OpenRouter', 'https://openrouter.ai/api/v1/chat/completions', env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL));
  return list;
}

export function parseJson(text: string): any {
  const clean = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON in reply');
  return JSON.parse(clean.slice(start, end + 1));
}

export async function askModel(ask: Ask): Promise<{ json: any; provider: string }> {
  const [first, second, ...others] = providers();
  if (!first) throw new DataError('No AI provider is configured. Set GEMINI_API_KEY or GROQ_API_KEY.', 503, 'needs-key');
  // The second provider gives the second opinion at the same moment, so fall back to it last:
  // asking it twice at once would burn through its rate limit.
  const failures: string[] = [];
  for (const p of [first, ...others, ...(second ? [second] : [])]) {
    try {
      return { json: parseJson(await p.run(ask)), provider: p.name };
    } catch (e) {
      failures.push(`${p.name}: ${e instanceof Error ? e.message : 'failed'}`);
    }
  }
  console.error('AI providers failed', failures);
  throw new DataError('The AI services are busy right now. Try again in a minute.');
}
