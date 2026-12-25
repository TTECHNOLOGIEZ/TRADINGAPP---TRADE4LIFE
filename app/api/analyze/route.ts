import { ANALYSE_SYSTEM, READ_SYSTEM, analysisPrompt, toAnalysis, toReading, type Analysis, type ChartReading } from '@/lib/analysis';
import { DataError, errorResponse, getCandles } from '@/lib/data';
import { guard } from '@/lib/guard';
import { snapshot, type Candle } from '@/lib/indicators';
import { isTimeframe, resolveMarket, type Timeframe } from '@/lib/markets';
import { askModel, parseJson, providers, type Ask } from '@/lib/providers';
import { CONTEXT_RULES, getContext } from '@/lib/sources';
import { saveCall } from '@/lib/calls';

export const maxDuration = 60;

const IMAGE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/;

/** Maps a chart's own timeframe label ("60", "4H", "Daily") onto one we have candles for. */
function toTimeframe(label: string | null): Timeframe {
  const s = (label ?? '').toLowerCase();
  if (/^(1d|d|daily|1 day|1w|w)$/.test(s)) return '1d';
  if (/^(1|3|5|15)\s?(m|min)?$/.test(s)) return '15m';
  return '1h';
}

/** A different model reads the same evidence. Its failure never blocks the main read. */
async function secondOpinion(ask: Ask, price?: number): Promise<{ name: string; analysis: Analysis } | null> {
  const other = providers()[1];
  if (!other) return null;
  try {
    return { name: other.name, analysis: toAnalysis(parseJson(await other.run(ask)), price) };
  } catch {
    return null;
  }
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
    await guard(req);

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
    let context: Awaited<ReturnType<typeof getContext>> | undefined;
    if (market) {
      const [feed, wider] = await Promise.allSettled([getCandles(market, tf), getContext(market)]);
      if (wider.status === 'fulfilled') context = wider.value;
      if (feed.status === 'fulfilled') ({ candles, source } = feed.value);
      // Without candles or an image we still need at least a real price to talk about.
      else if (!image && !context?.latestPrice) throw feed.reason;
    }
    const snap = candles ? snapshot(candles) : null;
    const price = snap?.last ?? context?.latestPrice?.price;
    const anchor = price ?? reading?.lastPrice ?? undefined;

    const ask: Ask = {
      system: `${ANALYSE_SYSTEM}\n${CONTEXT_RULES}`,
      prompt: `${analysisPrompt({
        market: market?.symbol ?? reading?.symbol ?? 'unidentified',
        timeframe: snap ? tf : (reading?.timeframe ?? undefined),
        snapshot: snap,
        candles,
        observations: reading?.observations,
        question,
      })}\nWider context: ${JSON.stringify(context ?? {})}`,
    };
    const [{ json, provider }, second] = await Promise.all([askModel(ask), secondOpinion(ask, anchor)]);

    const warnings: string[] = [];
    if (!snap && image) warnings.push('No live candles were available for this market, so this read rests mainly on the image.');
    if (!snap && !image) warnings.push('No candle feed for this market, so this read uses price, news and company figures only and gives no levels.');
    if (price && reading?.lastPrice && Math.abs(reading.lastPrice / price - 1) > 0.03)
      warnings.push('The price in your image differs from the live price by more than 3%. The screenshot may be old or of another market.');

    let analysis: Analysis;
    try {
      analysis = toAnalysis(json, anchor);
    } catch {
      throw new DataError('The AI reply was incomplete. Try again.');
    }
    if (!snap && !image) analysis = { ...analysis, trigger: null, target: null, invalidation: null };

    let credit = provider;
    if (second && second.name !== provider) {
      const agrees = second.analysis.bias === analysis.bias;
      credit += agrees ? `; ${second.name} independently agreed` : `; ${second.name} disagreed`;
      if (!agrees) {
        analysis = { ...analysis, confidence: 'low' };
        warnings.push(`Second opinion: ${second.name} read the same evidence as ${second.analysis.bias}. Treat this market as unclear.`);
      }
    }
    const createdAt = candles?.at(-1)?.time ?? Math.floor(Date.now() / 1000);
    if (market && snap) await saveCall(market.symbol, tf, createdAt, analysis);
    return Response.json({
      analysis,
      reading,
      warnings,
      provider: credit,
      market: market?.symbol ?? null,
      timeframe: snap ? tf : null,
      price: price ?? null,
      source: source ?? context?.latestPrice?.source ?? null,
      createdAt,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
