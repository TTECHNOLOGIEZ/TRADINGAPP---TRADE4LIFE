import { errorResponse } from '@/lib/data';
import { resolveMarket } from '@/lib/markets';
import { getNews } from '@/lib/sources';

export async function GET(req: Request) {
  try {
    const items = await getNews(resolveMarket(new URL(req.url).searchParams.get('symbol')));
    return Response.json({ items, source: 'Finnhub' });
  } catch (e) {
    return errorResponse(e);
  }
}
