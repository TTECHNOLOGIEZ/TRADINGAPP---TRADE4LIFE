// Server-only: the server's own copy of each call, graded on a schedule. Needs Upstash Redis.
import type { Analysis } from './analysis';
import { gradeFromStart } from './grading';
import { isFinal, type Call } from './practice';
import { redis, redisConfig } from './redis';

export function toCall(market: string, timeframe: string, createdAt: number, a: Analysis): Call | null {
  if (a.bias === 'neutral' || a.trigger === null || a.target === null || a.invalidation === null) return null;
  // One call per candle: the same id as the browser uses, so a re-roll cannot add a second one.
  return {
    id: `${market}-${timeframe}-${createdAt}`,
    market, timeframe, createdAt, bias: a.bias, trigger: a.trigger, target: a.target, invalidation: a.invalidation, status: 'waiting',
  };
}

/** Recording is best effort: a storage failure must not lose the visitor's analysis. */
export async function saveCall(market: string, timeframe: string, createdAt: number, analysis: Analysis): Promise<void> {
  const call = toCall(market, timeframe, createdAt, analysis);
  if (!call || !redisConfig()) return;
  try {
    // HSETNX keeps the first copy, so a repeat cannot reset a graded result.
    if (await redis(['HSETNX', 't4l:calls', call.id, JSON.stringify(call)])) await redis(['SADD', 't4l:open', call.id]);
  } catch (e) {
    console.error('Could not record call', e instanceof Error ? e.message : e);
  }
}

/** Safe to run twice: each call is regraded from its own creation time. */
export async function gradeOpenCalls(maxPages = 150) {
  const ids: string[] = await redis(['SMEMBERS', 't4l:open']);
  const budget = { pages: maxPages };
  let graded = 0;
  let failed = 0;
  // Random order, so a long queue cannot starve the same calls every day.
  for (const id of ids.sort(() => Math.random() - 0.5)) {
    if (budget.pages <= 0) break;
    try {
      const raw = await redis(['HGET', 't4l:calls', id]);
      if (!raw) continue;
      const call: Call = JSON.parse(raw);
      const status = await gradeFromStart(call, budget);
      if (status !== call.status) await redis(['HSET', 't4l:calls', id, JSON.stringify({ ...call, status })]);
      if (isFinal(status)) await redis(['SREM', 't4l:open', id]);
      graded++;
    } catch (e) {
      failed++;
      console.error('Grading failed', id, e instanceof Error ? e.message : e);
    }
  }
  return { open: ids.length, graded, failed };
}
