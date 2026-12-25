import { DataError, errorResponse } from '@/lib/data';
import { batchQuotes } from '@/lib/quotes';
import { quoteFor } from '@/lib/sources';

export async function GET(req: Request) {
  try {
    const symbols = (new URL(req.url).searchParams.get('symbols') ?? '').split(',').filter(Boolean);
    if (symbols.length === 0 || symbols.length > 20) throw new DataError('Ask for 1 to 20 symbols.', 400, 'bad-request');
    return Response.json({ quotes: await batchQuotes(symbols, quoteFor, Boolean(process.env.TWELVEDATA_API_KEY)) });
  } catch (e) {
    return errorResponse(e);
  }
}
