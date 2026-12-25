import { checkModels, type ModelStatus } from '@/lib/modelCheck';
import { healthOf } from '@/lib/providers';
import { redisConfig } from '@/lib/redis';

export const dynamic = 'force-dynamic';

// Cached so that visitors cannot use this page to hammer the providers.
let cached: { at: number; models: ModelStatus[] } | undefined;

/** Which services are set up and working. Reports names and states only, never a key. */
export async function GET() {
  if (!cached || Date.now() - cached.at > 5 * 60 * 1000) cached = { at: Date.now(), models: await checkModels() };
  const set = (name: string) => Boolean(process.env[name]);
  return Response.json({
    models: cached.models.map((m) => {
      const h = healthOf(m.provider);
      return { ...m, latencyMs: h.latencyMs, lastError: h.lastError };
    }),
    services: {
      redis: Boolean(redisConfig()),
      stockCandles: set('TWELVEDATA_API_KEY'),
      news: set('FINNHUB_API_KEY'),
      macro: set('FRED_API_KEY'),
      nightlyGrading: set('CRON_SECRET') && Boolean(redisConfig()),
    },
  });
}
