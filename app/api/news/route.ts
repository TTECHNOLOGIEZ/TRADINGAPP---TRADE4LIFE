import { DataError, errorResponse, getJson } from '@/lib/data';
import { resolveMarket } from '@/lib/markets';

export async function GET(req: Request) {
  try {
    const key = process.env.FINNHUB_API_KEY;
    if (!key) throw new DataError('News needs FINNHUB_API_KEY.', 503, 'needs-key');
    const market = resolveMarket(new URL(req.url).searchParams.get('symbol'));
    const day = (offset: number) => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
    const path =
      market?.kind === 'stock'
        ? `company-news?symbol=${market.symbol}&from=${day(7)}&to=${day(0)}`
        : `news?category=${market?.kind === 'crypto' ? 'crypto' : market?.kind === 'fx' ? 'forex' : 'general'}`;
    const rows = await getJson(`https://finnhub.io/api/v1/${path}&token=${key}`, 'Finnhub', 300);
    const items = (Array.isArray(rows) ? rows : [])
      .filter((r: any) => r.headline && /^https?:\/\//.test(r.url))
      .slice(0, 8)
      .map((r: any) => ({ headline: r.headline, url: r.url, source: r.source, time: r.datetime }));
    return Response.json({ items, source: 'Finnhub' });
  } catch (e) {
    return errorResponse(e);
  }
}
