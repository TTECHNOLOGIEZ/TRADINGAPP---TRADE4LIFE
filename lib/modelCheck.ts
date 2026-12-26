// Server-only: checks each configured model id against its provider's live list. Listing costs no tokens.
import { providers, vendorOf } from './providers';

export type ModelStatus = { provider: string; model: string; status: 'listed' | 'missing' | 'key refused' | 'rate limited' | 'unreachable' };
type Env = Record<string, string | undefined>;

const LISTS: Record<string, (env: Env) => { url: string; headers: Record<string, string>; ids: (body: any) => string[] }> = {
  Gemini: (env) => ({
    url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
    headers: { 'x-goog-api-key': env.GEMINI_API_KEY! },
    ids: (b) => (b.models ?? []).map((m: any) => String(m.name).replace(/^models\//, '')),
  }),
  Groq: (env) => openaiList('https://api.groq.com/openai/v1/models', env.GROQ_API_KEY!),
  OpenAI: (env) => openaiList('https://api.openai.com/v1/models', env.OPENAI_API_KEY!),
  OpenRouter: (env) => openaiList('https://openrouter.ai/api/v1/models', env.OPENROUTER_API_KEY!),
};

function openaiList(url: string, key: string) {
  return { url, headers: { Authorization: `Bearer ${key}` }, ids: (b: any) => (b.data ?? []).map((m: any) => String(m.id)) };
}

export async function checkModels(env: Env = process.env, fetcher: typeof fetch = fetch): Promise<ModelStatus[]> {
  return Promise.all(
    providers(env).map(async ({ name, model }): Promise<ModelStatus> => {
      const { url, headers, ids } = LISTS[vendorOf(name)](env);
      const is = (status: ModelStatus['status']) => ({ provider: name, model, status });
      try {
        const res = await fetcher(url, { headers, signal: AbortSignal.timeout(6000) });
        if (res.status === 401 || res.status === 403) return is('key refused');
        if (res.status === 429) return is('rate limited');
        if (!res.ok) return is('unreachable');
        return is(ids(await res.json()).includes(model) ? 'listed' : 'missing');
      } catch {
        return is('unreachable');
      }
    }),
  );
}
