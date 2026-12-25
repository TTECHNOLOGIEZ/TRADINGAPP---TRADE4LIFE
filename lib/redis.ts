// Server-only: Upstash Redis over REST, so no client library is needed.
type Env = Record<string, string | undefined>;

export function redisConfig(env: Env = process.env) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  return url && token ? { url, token } : null;
}

export async function redis(command: (string | number)[], env: Env = process.env): Promise<any> {
  const config = redisConfig(env);
  if (!config) throw new Error('Redis is not configured');
  const res = await fetch(config.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    cache: 'no-store',
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error(`Redis returned ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error('Redis rejected the command');
  return body.result;
}
