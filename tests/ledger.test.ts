import { describe, expect, it } from 'vitest';
import { GENESIS, appendEntry, canonicalJson, hashEntry, verifyAnchor, verifyChain, type LedgerEntry } from '../lib/ledger';

function build(payloads: string[]): LedgerEntry[] {
  const chain: LedgerEntry[] = [];
  for (const p of payloads) chain.push(appendEntry(chain, p));
  return chain;
}

describe('call ledger', () => {
  it('starts at the genesis hash and links each entry to the one before', () => {
    const chain = build(['a', 'b', 'c']);
    expect(chain[0].prevHash).toBe(GENESIS);
    expect(chain[1].prevHash).toBe(chain[0].hash);
    expect(chain[2].seq).toBe(3);
    expect(verifyChain(chain)).toEqual({ ok: true, length: 3, latestHash: chain[2].hash });
  });

  it('an empty chain is valid', () => {
    expect(verifyChain([])).toEqual({ ok: true, length: 0, latestHash: GENESIS });
  });

  it('editing a stored call breaks its own hash', () => {
    const chain = build(['call: BTC up', 'call: ETH down']);
    chain[0] = { ...chain[0], payload: 'call: BTC down' };
    expect(verifyChain(chain)).toEqual({ ok: false, failAt: 0, reason: 'hash-mismatch' });
  });

  it('editing and re-hashing a call still breaks the next link', () => {
    const chain = build(['x', 'y', 'z']);
    chain[0] = { ...chain[0], payload: 'changed', hash: hashEntry(1, 'changed', GENESIS) };
    expect(verifyChain(chain)).toEqual({ ok: false, failAt: 1, reason: 'link-broken' });
  });

  it('deleting a call in the middle is detected as a sequence gap', () => {
    const chain = build(['a', 'b', 'c']);
    chain.splice(1, 1);
    expect(verifyChain(chain)).toEqual({ ok: false, failAt: 1, reason: 'seq-gap' });
  });

  it('a published anchor catches a removed or rewritten tail', () => {
    const chain = build(['a', 'b', 'c']);
    const anchor = { seq: 3, hash: chain[2].hash };
    expect(verifyAnchor(chain, anchor)).toEqual({ ok: true });
    expect(verifyAnchor(chain.slice(0, 2), anchor)).toEqual({ ok: false, reason: 'anchor-missing' });
    expect(verifyAnchor(build(['a', 'b', 'd']), anchor)).toEqual({ ok: false, reason: 'anchor-mismatch' });
  });

  it('canonical JSON ignores key order and drops undefined fields', () => {
    expect(canonicalJson({ b: 1, a: { d: '2', c: [3] } })).toBe('{"a":{"c":[3],"d":"2"},"b":1}');
    expect(canonicalJson({ a: { c: [3], d: '2' }, b: 1, x: undefined })).toBe(canonicalJson({ b: 1, a: { d: '2', c: [3] } }));
  });
});
