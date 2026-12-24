import { DataError, errorResponse } from '@/lib/data';
import { resolveMarket } from '@/lib/markets';
import { getCompany } from '@/lib/sources';

export async function GET(req: Request) {
  try {
    const market = resolveMarket(new URL(req.url).searchParams.get('symbol'));
    if (!market) throw new DataError('Unknown symbol.', 400, 'bad-request');
    return Response.json(await getCompany(market));
  } catch (e) {
    return errorResponse(e);
  }
}
