// Server-only: one shared read per market, timeframe and closed candle. The first read is final.
import { redis, redisConfig } from './redis';

const memory = new Map<string, unknown>();
const pending = new Map<string, Promise<unknown>>();
const TTL = 60 * 60 * 24 * 8;

export const readKey = (market: string, tf: string, closedCandle: number) => `t4l:read:${market}:${tf}:${closedCandle}`;
export const forgetReads = () => (memory.clear(), pending.clear());

async function load(key: string): Promise<unknown> {
  if (memory.has(key)) return memory.get(key);
  if (!redisConfig()) return undefined;
  try {
    const raw = await redis(['GET', key]);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

/** Stores the read unless one is already there, and returns whichever copy won. */
async function keep<T>(key: string, value: T): Promise<T> {
  if (redisConfig()) {
    try {
      if (!(await redis(['SET', key, JSON.stringify(value), 'NX', 'EX', TTL]))) {
        const first = await redis(['GET', key]);
        if (first) return JSON.parse(first);
      }
    } catch (e) {
      console.error('Could not store the shared read', e instanceof Error ? e.message : e);
    }
  }
  if (memory.size > 500) memory.clear();
  memory.set(key, value);
  return value;
}

/**
 * Returns the stored read, or makes it once. `make` runs only when nobody has read this candle yet,
 * so `guard` and the model call inside it are paid for once.
 */
export async function sharedRead<T>(key: string, make: () => Promise<T>): Promise<T> {
  const found = await load(key);
  if (found !== undefined) return found as T;
  let running = pending.get(key) as Promise<T> | undefined;
  if (!running) {
    running = make().then((value) => keep(key, value)).finally(() => pending.delete(key));
    pending.set(key, running);
  }
  return running;
}
