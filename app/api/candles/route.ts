import { DataError, errorResponse, getCandles } from '@/lib/data';
import { isTimeframe, resolveMarket } from '@/lib/markets';

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  try {
    const market = resolveMarket(q.get('symbol'));
    const tf = q.get('tf') ?? '1h';
    if (!market || !isTimeframe(tf)) throw new DataError('Unknown symbol or timeframe.', 400, 'bad-request');
    return Response.json({ ...(await getCandles(market, tf)), market });
  } catch (e) {
    return errorResponse(e);
  }
}
