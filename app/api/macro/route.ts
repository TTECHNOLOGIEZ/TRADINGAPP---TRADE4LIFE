import { DataError, errorResponse, getJson } from '@/lib/data';

const SERIES = [
  { id: 'DGS10', label: 'US 10-year yield', units: 'lin' },
  { id: 'FEDFUNDS', label: 'Fed funds rate', units: 'lin' },
  { id: 'CPIAUCSL', label: 'US inflation, yearly', units: 'pc1' },
  { id: 'UNRATE', label: 'US unemployment', units: 'lin' },
];

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const key = process.env.FRED_API_KEY;
    if (!key) throw new DataError('Macro figures need FRED_API_KEY.', 503, 'needs-key');
    const items = await Promise.all(
      SERIES.map(async ({ id, label, units }) => {
        const body = await getJson(
          `https://api.stlouisfed.org/fred/series/observations?series_id=${id}&units=${units}&sort_order=desc&limit=5&file_type=json&api_key=${key}`,
          'FRED',
          3600,
        );
        const latest = body.observations?.find((o: any) => o.value !== '.');
        return latest ? { label, value: Number(latest.value), date: latest.date } : null;
      }),
    );
    return Response.json({ items: items.filter(Boolean) });
  } catch (e) {
    return errorResponse(e);
  }
}
