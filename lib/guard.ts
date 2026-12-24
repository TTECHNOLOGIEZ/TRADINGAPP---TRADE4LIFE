// Protects paid AI keys on a public site. Counters are per server instance, so also set
// spend limits at each provider and a firewall rate limit at your host.
import { createHash, timingSafeEqual } from 'node:crypto';
import { DataError } from './data';

const WINDOW = 10 * 60 * 1000;
const PER_WINDOW = 8;
const hits = new Map<string, number[]>();
let day = '';
let used = 0;

const hash = (v: string) => createHash('sha256').update(v).digest();

export function guard(req: Request, now = Date.now()): void {
  const code = process.env.SITE_ACCESS_CODE;
  if (code && !timingSafeEqual(hash(code), hash(req.headers.get('x-access-code') ?? '')))
    throw new DataError('This site needs an access code for AI analysis.', 401, 'needs-code');

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW);
  if (recent.length >= PER_WINDOW) throw new DataError('Too many analyses. Try again in a few minutes.', 429, 'rate-limit');

  const today = new Date(now).toISOString().slice(0, 10);
  if (today !== day) [day, used] = [today, 0];
  if (used >= Number(process.env.AI_DAILY_LIMIT || 200)) throw new DataError('Today’s AI limit is used up.', 429, 'daily-limit');

  used++;
  if (hits.size > 5000) hits.clear();
  hits.set(ip, [...recent, now]);
}
