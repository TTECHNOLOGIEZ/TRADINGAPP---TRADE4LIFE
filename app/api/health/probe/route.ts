import { errorResponse } from '@/lib/data';
import { guard } from '@/lib/guard';
import { markFailed, markGood, providers } from '@/lib/providers';

export const maxDuration = 30;
export const dynamic = 'force-dynamic';

type Result = { provider: string; model: string; ok: boolean; ms: number; reason: string | null };
let cached: { at: number; results: Result[] } | undefined;

/**
 * Asks every provider for one word and says exactly why any of them failed. It spends real quota, so it
 * counts against the visitor's AI allowance and is kept for ten minutes.
 */
export async function GET(req: Request) {
  try {
    if (!cached || Date.now() - cached.at > 10 * 60 * 1000) {
      await guard(req);
      const results = await Promise.all(
        providers().map(async (p): Promise<Result> => {
          const began = Date.now();
          const done = (reason: string | null) => ({ provider: p.name, model: p.model, ok: !reason, ms: Date.now() - began, reason });
          try {
            const text = await p.run({ system: 'Reply with JSON only.', prompt: 'Reply with {"ok":true}' }, AbortSignal.timeout(20_000));
            if (!text) throw new Error('empty reply');
            markGood(p.name, Date.now() - began);
            return done(null);
          } catch (e) {
            const error = e instanceof Error && e.name === 'TimeoutError' ? new Error('timed out after 20 seconds') : e;
            markFailed(p.name, error);
            return done(error instanceof Error ? error.message : 'failed');
          }
        }),
      );
      cached = { at: Date.now(), results };
    }
    return Response.json({ checkedAt: new Date(cached.at).toISOString(), results: cached.results });
  } catch (e) {
    return errorResponse(e);
  }
}
