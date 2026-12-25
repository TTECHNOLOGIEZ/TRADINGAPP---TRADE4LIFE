// Server-only: a tamper-evident log for calls. Each entry stores the hash of the entry before it,
// so editing, removing or re-writing a call is detectable. A published anchor (the latest seq and
// hash, committed somewhere public) also catches a removed or rewritten tail.
// No I/O here: storage (append-only database rows) is handled elsewhere.
import { createHash } from 'node:crypto';

export type LedgerEntry = { seq: number; payload: string; prevHash: string; hash: string };

export const GENESIS = '0'.repeat(64);

export function hashEntry(seq: number, payload: string, prevHash: string): string {
  return createHash('sha256').update(`${seq}|${prevHash}|${payload}`).digest('hex');
}

/** Stable JSON: object keys sorted, undefined dropped, so the same call always hashes the same way. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const parts = Object.keys(obj)
    .sort()
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`);
  return `{${parts.join(',')}}`;
}

export function appendEntry(chain: LedgerEntry[], payload: string): LedgerEntry {
  const last = chain[chain.length - 1];
  const seq = last ? last.seq + 1 : 1;
  const prevHash = last ? last.hash : GENESIS;
  return { seq, payload, prevHash, hash: hashEntry(seq, payload, prevHash) };
}

export type ChainCheck =
  | { ok: true; length: number; latestHash: string }
  | { ok: false; failAt: number; reason: 'seq-gap' | 'link-broken' | 'hash-mismatch' };

export function verifyChain(chain: LedgerEntry[]): ChainCheck {
  let prev = GENESIS;
  let expectedSeq = 1;
  for (const [i, e] of chain.entries()) {
    if (e.seq !== expectedSeq) return { ok: false, failAt: i, reason: 'seq-gap' };
    if (e.prevHash !== prev) return { ok: false, failAt: i, reason: 'link-broken' };
    if (hashEntry(e.seq, e.payload, e.prevHash) !== e.hash) return { ok: false, failAt: i, reason: 'hash-mismatch' };
    prev = e.hash;
    expectedSeq++;
  }
  return { ok: true, length: chain.length, latestHash: prev };
}

export type Anchor = { seq: number; hash: string };

/** Checks that the chain still contains the published anchor at the same position. */
export function verifyAnchor(chain: LedgerEntry[], anchor: Anchor): { ok: true } | { ok: false; reason: 'anchor-missing' | 'anchor-mismatch' } {
  if (chain.length < anchor.seq) return { ok: false, reason: 'anchor-missing' };
  if (chain[anchor.seq - 1].hash !== anchor.hash) return { ok: false, reason: 'anchor-mismatch' };
  return { ok: true };
}
