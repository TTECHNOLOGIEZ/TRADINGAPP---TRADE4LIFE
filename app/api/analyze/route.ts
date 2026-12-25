import { ANALYSE_SYSTEM, READ_SYSTEM, analysisPrompt, toAnalysis, toReading, type Analysis, type ChartReading } from '@/lib/analysis';
import { DataError, INTERVAL, errorResponse, getCandles } from '@/lib/data';
import { guard } from '@/lib/guard';
import { snapshot, type Candle } from '@/lib/indicators';
import { isTimeframe, resolveMarket, type Timeframe } from '@/lib/markets';
import { askModel, route, type Ask } from '@/lib/providers';
import { CONTEXT_RULES, getContext } from '@/lib/sources';
import { saveCall } from '@/lib/calls';
import { readKey, sharedRead } from '@/lib/reads';

export const maxDuration = 30;

const IMAGE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/;

/** Maps a chart's own timeframe label ("60", "4H", "Daily") onto one we have candles for. */
function toTimeframe(label: string | null): Timeframe {
  const s = (label ?? '').toLowerCase();
  if (/^(1d|d|daily|1 day|1w|w)$/.test(s)) return '1d';
  if (/^(1|3|5|15)\s?(m|min)?$/.test(s)) return '15m';
  return '1h';
}

/** A model from another provider reads the same evidence. Its failure never blocks the main read. */
async function secondOpinion(ask: Ask, mainProvider: string, deadlineMs: number, price?: number) {
  if (deadlineMs < 2000) return null;
  try {
    const answer = await route(ask, { exclude: [mainProvider], deadlineMs, hedgeMs: deadlineMs / 2 });
    return { name: answer.provider, analysis: toAnalysis(answer.json, price) };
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

    // A plain read of a market is shared by everyone. A question or an image is personal: it is never
    // cached and never enters the public record.
    const personal = Boolean(question || image);
    const tfAsked: Timeframe | undefined = isTimeframe(body.tf) ? body.tf : undefined;

    const make = async (preloaded?: { candles: Candle[]; source: string }) => {
    const began = Date.now();
    await guard(req);

    let reading: ChartReading | undefined;
    if (image) {
      const { json } = await askModel({ system: READ_SYSTEM, prompt: 'Read this chart.', image });
      reading = toReading(json);
      if (!reading.isChart) throw new DataError('That image does not look like a price chart.', 422, 'not-chart');
    }

    // The visitor's choice wins over whatever the model read from the picture.
    const market = chosen ?? resolveMarket(reading?.symbol);
    const tf = tfAsked ?? toTimeframe(reading?.timeframe ?? null);
    let candles: Candle[] | undefined;
    let source: string | undefined;
    let context: Awaited<ReturnType<typeof getContext>> | undefined;
    if (market) {
      const [feed, wider] = await Promise.allSettled([preloaded ? Promise.resolve(preloaded) : getCandles(market, tf), getContext(market)]);
      if (wider.status === 'fulfilled') context = wider.value;
      if (feed.status === 'fulfilled') ({ candles, source } = feed.value);
      // Without candles or an image we still need at least a real price to talk about.
      else if (!image && !context?.latestPrice) throw feed.reason;
    }
    // Indicators use closed candles only, so the same candle always gives the same evidence.
    const closed = candles?.filter((c) => c.time + INTERVAL[tf] <= Date.now() / 1000);
    const snap = closed ? snapshot(closed) : null;
    const price = snap?.last ?? context?.latestPrice?.price;
    const anchor = price ?? reading?.lastPrice ?? undefined;

    const ask: Ask = {
      system: `${ANALYSE_SYSTEM}\n${CONTEXT_RULES}`,
      prompt: `${analysisPrompt({
        market: market?.symbol ?? reading?.symbol ?? 'unidentified',
        timeframe: snap ? tf : (reading?.timeframe ?? undefined),
        snapshot: snap,
        candles: closed,
        observations: reading?.observations,
        question,
      })}\nWider context: ${JSON.stringify(context ?? {})}`,
    };
    const { json, provider } = await askModel(ask);
    // Whatever is left of ten seconds goes to the second opinion.
    const second = await secondOpinion(ask, provider, Math.min(6000, 9500 - (Date.now() - began)), anchor);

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
    if (!second) credit += '; one model only';
    else {
      const agrees = second.analysis.bias === analysis.bias;
      credit += agrees ? `; ${second.name} independently agreed` : `; ${second.name} disagreed`;
      if (!agrees) {
        analysis = { ...analysis, confidence: 'low' };
        warnings.push(`Second opinion: ${second.name} read the same evidence as ${second.analysis.bias}. Treat this market as unclear.`);
      }
    }
    const createdAt = candles?.at(-1)?.time ?? Math.floor(Date.now() / 1000);
    if (market && snap && !personal) await saveCall(market.symbol, tf, createdAt, analysis);
    return {
      analysis,
      reading,
      warnings,
      provider: credit,
      market: market?.symbol ?? null,
      timeframe: snap ? tf : null,
      price: price ?? null,
      source: source ?? context?.latestPrice?.source ?? null,
      createdAt,
      shared: !personal,
    };
    };

    if (!personal && chosen) {
      const tf = tfAsked ?? '1h';
      const feed = await getCandles(chosen, tf).catch(() => undefined);
      const last = feed?.candles.filter((c) => c.time + INTERVAL[tf] <= Date.now() / 1000).at(-1);
      if (feed && last) return Response.json(await sharedRead(readKey(chosen.symbol, tf, last.time), () => make(feed)));
      return Response.json(await make(feed));
    }
    return Response.json(await make());
  } catch (e) {
    return errorResponse(e);
  }
}
