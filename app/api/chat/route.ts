import { DataError, errorResponse } from '@/lib/data';
import { gather } from '@/lib/evidence';
import { guard } from '@/lib/guard';
import { openStream, type Ask } from '@/lib/providers';
import { CHAT_SYSTEM, buildPrompt, cleanHistory, isStyle } from '@/lib/workspace';

export const maxDuration = 60;

const MAX_BODY = 3_000_000;
// A conversation needs more turns than one-off analyses do. The daily limit still applies to both.
const CHATS_PER_WINDOW = 25;

function toImage(value: any): Ask['image'] {
  if (!value) return undefined;
  if (!/^image\/(png|jpeg|webp)$/.test(value.mime) || typeof value.base64 !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(value.base64))
    throw new DataError('That image could not be read. Use PNG, JPEG or WebP.', 400, 'bad-request');
  return { mime: value.mime, base64: value.base64 };
}

/**
 * Replies as one JSON object per line: the evidence first, then the model's name, its words, and
 * either `done` or a plain-English `error`.
 */
export async function POST(req: Request) {
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) throw new DataError('That message is too large.', 413, 'bad-request');
    let body: any = null;
    try {
      body = JSON.parse(raw);
    } catch {
      // Falls through to the empty-message error below.
    }
    const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 4000) : '';
    if (!message) throw new DataError('Write a message first.', 400, 'bad-request');
    const image = toImage(body.image);
    await guard(req, Date.now(), CHATS_PER_WINDOW);

    const stop = new AbortController();
    req.signal.addEventListener('abort', () => stop.abort(), { once: true });
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: object) => {
          if (!stop.signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        };
        try {
          const evidence = await gather(message, Array.isArray(body.symbols) ? body.symbols.slice(0, 3) : []);
          send({ t: 'evidence', ...evidence });
          const prompt = buildPrompt(message, cleanHistory(body.history), evidence, {
            notes: typeof body.notes === 'string' ? body.notes.slice(0, 3000) : '',
            journal: typeof body.journal === 'string' ? body.journal.slice(0, 3000) : undefined,
            style: isStyle(body.style) ? body.style : 'balanced',
          });
          const answer = await openStream(
            { system: CHAT_SYSTEM, prompt, image },
            { prefer: typeof body.prefer === 'string' ? body.prefer : undefined, signal: stop.signal },
          );
          send({ t: 'model', provider: answer.provider, model: answer.model });
          for await (const v of answer.text) send({ t: 'text', v });
          send({ t: 'done' });
        } catch (e) {
          if (!(e instanceof DataError)) console.error('Chat stream failed', e instanceof Error ? e.message : e);
          send({ t: 'error', message: e instanceof DataError ? e.message : 'The reply was cut off. Try again.' });
        }
        if (!stop.signal.aborted) controller.close();
      },
      cancel: () => stop.abort(),
    });
    return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform' } });
  } catch (e) {
    return errorResponse(e);
  }
}
