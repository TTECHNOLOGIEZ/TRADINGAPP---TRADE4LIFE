// Small per-instance memory cache. It saves repeat AI calls; it is not a source of truth.
type Entry = { value: unknown; until: number };
const store = new Map<string, Entry>();

export function recall<T>(key: string, now = Date.now()): T | undefined {
  const hit = store.get(key);
  return hit && hit.until > now ? (hit.value as T) : undefined;
}

export function remember(key: string, value: unknown, ttlMs: number, now = Date.now()): void {
  if (store.size > 500) store.clear();
  store.set(key, { value, until: now + ttlMs });
}

export const forgetAll = () => store.clear();
