import { errorResponse, getJson } from '@/lib/data';
import { toMarkets, toMood } from '@/lib/pulse';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [stats, mood] = await Promise.all([
      getJson('https://api.exchange.coinbase.com/products/stats', 'Coinbase', 60),
      getJson('https://api.alternative.me/fng/?limit=2', 'Alternative.me', 1800).catch(() => null),
    ]);
    return Response.json({ mood: toMood(mood), markets: toMarkets(stats).slice(0, 60) });
  } catch (e) {
    return errorResponse(e);
  }
}
