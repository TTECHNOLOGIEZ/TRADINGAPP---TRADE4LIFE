'use client';
import { useCallback, useEffect, useState } from 'react';
import { migrate } from './migrate';

export function read<T>(key: string, fallback: T): T {
  try {
    migrate(localStorage);
    const raw = localStorage.getItem(key);
    const value = raw ? JSON.parse(raw) : fallback;
    return Array.isArray(fallback) && !Array.isArray(value) ? fallback : value;
  } catch {
    return fallback;
  }
}

export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private windows or full storage: keep working in memory.
  }
}

export function useStored<T>(key: string, initial: T[]) {
  const [items, setItems] = useState<T[]>(initial);
  useEffect(() => setItems(read(key, initial)), [key]);
  const save = useCallback(
    (next: (current: T[]) => T[]) => {
      const value = next(read<T[]>(key, []));
      write(key, value);
      setItems(value);
    },
    [key],
  );
  return [items, save] as const;
}
