// Protects paid AI keys on a public site. With Upstash Redis configured, limits are shared by every
// server instance and checked atomically; if Redis cannot be reached, AI requests are refused.
// Without it (local development), counters are per instance only.
import { createHash, timingSafeEqual } from 'node:crypto';
import { DataError } from './data';
import { redis, redisConfig } from './redis';

export const WINDOW = 10 * 60 * 1000;
export const PER_WINDOW = 8;
const hits = new Map<string, number[]>();
let day = '';
let used = 0;

const hash = (v: string) => createHash('sha256').update(v).digest();

// Check and count in one script, so parallel requests cannot slip past a limit.
const LIMIT_SCRIPT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1] - ARGV[2])
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then return 1 end
if tonumber(redis.call('GET', KEYS[2]) or '0') >= tonumber(ARGV[4]) then return 2 end
redis.call('ZADD', KEYS[1], ARGV[1], ARGV[5])
redis.call('PEXPIRE', KEYS[1], ARGV[2])
redis.call('INCR', KEYS[2])
redis.call('EXPIRE', KEYS[2], 172800)
return 0`;

const tooMany = () => new DataError('Too many analyses. Try again in a few minutes.', 429, 'rate-limit');
const spent = () => new DataError('Today’s AI limit is used up.', 429, 'daily-limit');

export async function guard(req: Request, now = Date.now()): Promise<void> {
  const code = process.env.SITE_ACCESS_CODE;
  if (code && !timingSafeEqual(hash(code), hash(req.headers.get('x-access-code') ?? '')))
    throw new DataError('This site needs an access code for AI analysis.', 401, 'needs-code');

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  const today = new Date(now).toISOString().slice(0, 10);
  const limit = Number(process.env.AI_DAILY_LIMIT || 200);

  if (redisConfig()) {
    let verdict: unknown;
    try {
      verdict = await redis([
        'EVAL', LIMIT_SCRIPT, 2,
        `t4l:ip:${hash(ip).toString('hex').slice(0, 24)}`, `t4l:day:${today}`,
        now, WINDOW, PER_WINDOW, limit, `${now}-${Math.random().toString(36).slice(2)}`,
      ]);
    } catch {
      throw new DataError('AI analysis is paused: the usage limiter cannot be reached. Charts still work.', 503, 'limiter-down');
    }
    if (verdict === 1) throw tooMany();
    if (verdict === 2) throw spent();
    if (verdict !== 0) throw new DataError('AI analysis is paused: the usage limiter gave no answer.', 503, 'limiter-down');
    return;
  }

  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW);
  if (recent.length >= PER_WINDOW) throw tooMany();
  if (today !== day) [day, used] = [today, 0];
  if (used >= limit) throw spent();
  used++;
  if (hits.size > 5000) hits.clear();
  hits.set(ip, [...recent, now]);
}
