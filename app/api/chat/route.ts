import { DataError, errorResponse, getCandles } from '@/lib/data';
import { guard } from '@/lib/guard';
import { snapshot } from '@/lib/indicators';
import { resolveMarket } from '@/lib/markets';
import { route } from '@/lib/providers';
import { CHAT_SYSTEM, buildPrompt, cleanHistory, toReply } from '@/lib/workspace';

export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    if (Number(req.headers.get('content-length') ?? 0) > 60_000) throw new DataError('That message is too large.', 413, 'bad-request');
    const body = await req.json().catch(() => null);
    const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 2000) : '';
    if (!message) throw new DataError('Write a message first.', 400, 'bad-request');
    await guard(req);

    const symbols: unknown[] = Array.isArray(body.symbols) ? body.symbols.slice(0, 3) : [];
    const markets = symbols.map(resolveMarket).filter((m) => m !== null);
    const data: Record<string, unknown> = {};
    await Promise.all(
      markets.map(async (m) => {
        try {
          const { candles, source } = await getCandles(m, '1h');
          data[m.symbol] = { source, timeframe: '1h', ...snapshot(candles) };
        } catch {
          data[m.symbol] = 'unavailable';
        }
      }),
    );
    if (typeof body.journal === 'string') data.journal = body.journal.slice(0, 3000);
    const notes = typeof body.notes === 'string' ? body.notes.slice(0, 2000) : '';

    const { json, provider } = await route(
      { system: CHAT_SYSTEM, prompt: buildPrompt(message, cleanHistory(body.history), data, notes) },
      { deadlineMs: 25_000, hedgeMs: 8_000 },
    );
    try {
      return Response.json({ ...toReply(json), provider });
    } catch {
      throw new DataError('The AI reply was incomplete. Try again.');
    }
  } catch (e) {
    return errorResponse(e);
  }
}
