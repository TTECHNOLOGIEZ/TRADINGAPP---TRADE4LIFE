import { ANALYSE_SYSTEM, READ_SYSTEM, analysisPrompt, toAnalysis, toReading, type ChartReading } from '@/lib/analysis';
import { DataError, errorResponse, getCandles } from '@/lib/data';
import { guard } from '@/lib/guard';
import { snapshot, type Candle } from '@/lib/indicators';
import { isTimeframe, resolveMarket, type Timeframe } from '@/lib/markets';
import { askModel } from '@/lib/providers';

export const maxDuration = 60;

const IMAGE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/;

/** Maps a chart's own timeframe label ("60", "4H", "Daily") onto one we have candles for. */
function toTimeframe(label: string | null): Timeframe {
  const s = (label ?? '').toLowerCase();
  if (/^(1d|d|daily|1 day|1w|w)$/.test(s)) return '1d';
  if (/^(1|3|5|15)\s?(m|min)?$/.test(s)) return '15m';
  return '1h';
}

export async function POST(req: Request) {
  try {
    if (Number(req.headers.get('content-length') ?? 0) > 4_200_000) throw new DataError('Image is too large.', 413, 'bad-request');
    const body = await req.json().catch(() => null);
    if (!body) throw new DataError('Invalid request.', 400, 'bad-request');
    const question = typeof body.question === 'string' ? body.question.slice(0, 400) : '';

    let image: { mime: string; base64: string } | undefined;
    if (body.image !== undefined) {
      const match = typeof body.image === 'string' && body.image.length < 4_000_000 ? body.image.match(IMAGE) : null;
      if (!match) throw new DataError('Upload a PNG, JPEG or WebP image under 3 MB.', 400, 'bad-request');
      image = { mime: match[1], base64: match[2] };
    }
    const chosen = resolveMarket(body.symbol);
    if (!image && !chosen) throw new DataError('Unknown symbol.', 400, 'bad-request');
    guard(req);

    let reading: ChartReading | undefined;
    if (image) {
      const { json } = await askModel({ system: READ_SYSTEM, prompt: 'Read this chart.', image });
      reading = toReading(json);
      if (!reading.isChart) throw new DataError('That image does not look like a price chart.', 422, 'not-chart');
    }

    // The visitor's choice wins over whatever the model read from the picture.
    const market = chosen ?? resolveMarket(reading?.symbol);
    const tf = isTimeframe(body.tf) ? body.tf : toTimeframe(reading?.timeframe ?? null);
    let candles: Candle[] | undefined;
    let source: string | undefined;
    if (market) {
      try {
        ({ candles, source } = await getCandles(market, tf));
      } catch (e) {
        if (!image) throw e;
      }
    }
    const snap = candles ? snapshot(candles) : null;

    const { json, provider } = await askModel({
      system: ANALYSE_SYSTEM,
      prompt: analysisPrompt({
        market: market?.symbol ?? reading?.symbol ?? 'unidentified',
        timeframe: snap ? tf : (reading?.timeframe ?? undefined),
        snapshot: snap,
        candles,
        observations: reading?.observations,
        question,
      }),
    });

    const warnings: string[] = [];
    if (!snap) warnings.push('No live data was available for this market, so this read rests on the image alone.');
    if (snap && reading?.lastPrice && Math.abs(reading.lastPrice / snap.last - 1) > 0.03)
      warnings.push('The price in your image differs from the live price by more than 3%. The screenshot may be old or of another market.');

    let analysis;
    try {
      analysis = toAnalysis(json, snap?.last ?? reading?.lastPrice ?? undefined);
    } catch {
      throw new DataError('The AI reply was incomplete. Try again.');
    }
    return Response.json({
      analysis,
      reading,
      warnings,
      provider,
      market: market?.symbol ?? null,
      timeframe: snap ? tf : null,
      price: snap?.last ?? null,
      source: source ?? null,
      createdAt: candles?.at(-1)?.time ?? Math.floor(Date.now() / 1000),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
