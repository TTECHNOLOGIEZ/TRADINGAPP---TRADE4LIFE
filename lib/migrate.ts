// Upgrades what earlier versions saved in the browser. The key names stay the same.
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export const SCHEMA = 2;

/** Keeps the first copy of anything about to be changed or that cannot be read. */
function backup(store: Store, key: string, raw: string) {
  const to = `t4l.backup.${key}`;
  if (store.getItem(to) === null) store.setItem(to, raw);
}

export function migrate(store: Store): void {
  if (Number(store.getItem('t4l.schema')) >= SCHEMA) return;
  for (const key of ['t4l.trades', 't4l.calls']) {
    const raw = store.getItem(key);
    if (raw === null) continue;
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      value = undefined;
    }
    // Backups are written before anything else, so a failure part way loses nothing.
    backup(store, key, raw);
    if (!Array.isArray(value) || key !== 't4l.calls') continue;
    // Grading now starts from each call's own time, so these can be graded after all.
    const next = value.map((c) => (c?.status === 'too old to grade' ? { ...c, status: 'waiting' } : c));
    store.setItem(key, JSON.stringify(next));
  }
  store.setItem('t4l.schema', String(SCHEMA));
}
