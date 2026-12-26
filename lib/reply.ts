// Turns a reply, even a half-streamed one, into blocks the page can draw.
import { formatFact, type Facts } from './workspace';

export type Inline =
  | { t: 'text' | 'code' | 'flag'; v: string }
  | { t: 'ref' | 'cite'; id: string }
  | { t: 'bold'; c: Inline[] };
export type Block =
  | { t: 'p' | 'h'; c: Inline[] }
  | { t: 'list'; ordered: boolean; items: Inline[][] }
  | { t: 'table'; rows: Inline[][][] }
  | { t: 'code'; v: string }
  | { t: 'plan'; raw: string; done: boolean };

// References, citations, bold, code, then anything that looks like a typed market figure.
const INLINE = /\{\{\s*([^{}\s]+)\s*\}\}|\[\[(N\d+)\]\]|\*\*([^*]+)\*\*|`([^`]+)`|(\$\s?\d[\d,]*(?:\.\d+)?[kKmMbB]?|\b\d{1,3}(?:,\d{3})+(?:\.\d+)?|\b\d+\.\d{2,}\b)/g;

/** `known` is what the person typed, so repeating their own number is not flagged. */
export function inline(text: string, known = ''): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > at) out.push({ t: 'text', v: text.slice(at, m.index) });
    at = m.index + m[0].length;
    if (m[1]) out.push({ t: 'ref', id: m[1] });
    else if (m[2]) out.push({ t: 'cite', id: m[2] });
    else if (m[3]) out.push({ t: 'bold', c: inline(m[3], known) });
    else if (m[4]) out.push({ t: 'code', v: m[4] });
    else out.push({ t: known.includes(m[5].replace(/^\$\s?/, '')) ? 'text' : 'flag', v: m[5] });
  }
  if (at < text.length) out.push({ t: 'text', v: text.slice(at) });
  return out;
}

const LIST = /^\s*(?:[-*•]|(\d+)[.)])\s+/;

export function parseReply(text: string, known = ''): Block[] {
  const lines = text
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    // A reference that is still arriving stays hidden until it is whole.
    .replace(/(\{\{[^{}]*\}?|\[\[[^\]]*\]?)$/, '')
    .split('\n');
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ t: 'p', c: inline(para.join(' '), known) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(/^\s*```(\w*)/);
    if (fence) {
      flush();
      const body: string[] = [];
      let done = false;
      while (++i < lines.length) {
        if (/^\s*```/.test(lines[i])) {
          done = true;
          break;
        }
        body.push(lines[i]);
      }
      blocks.push(fence[1] === 'plan' ? { t: 'plan', raw: body.join('\n'), done } : { t: 'code', v: body.join('\n') });
    } else if (!line.trim()) flush();
    else if (/^\s*#{1,5}\s+/.test(line)) {
      flush();
      blocks.push({ t: 'h', c: inline(line.replace(/^\s*#{1,5}\s+/, ''), known) });
    } else if (LIST.test(line)) {
      flush();
      const items: Inline[][] = [];
      const ordered = Boolean(line.match(LIST)![1]);
      for (; i < lines.length && LIST.test(lines[i]); i++) items.push(inline(lines[i].replace(LIST, ''), known));
      i--;
      blocks.push({ t: 'list', ordered, items });
    } else if (line.trim().startsWith('|')) {
      flush();
      const rows: Inline[][][] = [];
      for (; i < lines.length && lines[i].trim().startsWith('|'); i++) {
        if (/^[\s|:-]+$/.test(lines[i])) continue;
        rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((cell) => inline(cell.trim(), known)));
      }
      i--;
      blocks.push({ t: 'table', rows });
    } else para.push(line.trim());
  }
  flush();
  return blocks;
}

/** The reply as plain text with its figures filled in: for copying, reading aloud and history. */
export function plainReply(text: string, facts: Facts = {}): string {
  return text
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    .replace(/\{\{\s*([^{}\s]+)\s*\}\}/g, (_, id) => (facts[id] ? formatFact(facts[id]) : 'unknown figure'))
    .trim();
}
