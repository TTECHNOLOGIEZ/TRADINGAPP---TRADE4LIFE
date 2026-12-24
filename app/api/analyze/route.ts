import { ANALYSE_SYSTEM, READ_SYSTEM, analysisPrompt, toAnalysis, toReading, type Analysis, type ChartReading } from '@/lib/analysis';
import { recall, remember } from '@/lib/cache';
import { DataError, errorResponse, getCandles } from '@/lib/data';
import { depth } from '@/lib/depth';
import { guard } from '@/lib/guard';
import { snapshot, type Candle } from '@/lib/indicators';
import { isTimeframe, resolveMarket, type Timeframe } from '@/lib/markets';
import { askModel, trimNumbers, type Ask } from '@/lib/providers';
import { QUALITY_RULES, planQuality, qualityWarning, ruleRead } from '@/lib/quality';
import { CONTEXT_RULES, getContext } from '@/lib/sources';

export const maxDuration = 120;

const IMAGE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/;
const CACHE_MS = 5 * 60 * 1000;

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

    // Same market, timeframe and no question: one answer serves everyone for a few minutes.
    const cacheKey = !image && !question && chosen ? `read:${chosen.symbol}:${isTimeframe(body.tf) ? body.tf : '1h'}` : null;
    const cached = cacheKey ? recall<object>(cacheKey) : undefined;
    if (cached) return Response.json(cached);

    let reading: ChartReading | undefined;
    if (image) {
      reading = (await askModel({ system: READ_SYSTEM, prompt: 'Read this chart.', image }, { budgetMs: 35000, parse: toReading })).value;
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
    const deeper = candles ? depth(candles) : null;
    const price = snap?.last ?? context?.latestPrice?.price;
    const anchor = price ?? reading?.lastPrice ?? undefined;

    const ask: Ask = {
      system: `${ANALYSE_SYSTEM}\n${CONTEXT_RULES}\n${QUALITY_RULES}`,
      prompt: trimNumbers(
        `${analysisPrompt({
          market: market?.symbol ?? reading?.symbol ?? 'unidentified',
          timeframe: snap ? tf : (reading?.timeframe ?? undefined),
          snapshot: snap,
          candles,
          observations: reading?.observations,
          question,
        })}\nTrend strength and volume: ${JSON.stringify(deeper)}\nWider context: ${JSON.stringify(context ?? {})}`,
      ),
    };
    const parse = (json: any) => toAnalysis(json, anchor);
    const warnings: string[] = [];
    let analysis: Analysis;
    let credit: string;
    let ruleBased = false;
    let second: { value: Analysis; provider: string } | null = null;
    try {
      const main = await askModel(ask, { budgetMs: 40000, parse });
      analysis = main.value;
      credit = main.provider;
      // A different model reads the same evidence. Its failure never blocks the main read.
      second = await askModel(ask, { exclude: [main.provider, ...main.failed], budgetMs: 15000, parse }).catch(() => null);
    } catch (e) {
      if (!snap || !deeper || image) throw e;
      analysis = ruleRead(snap, deeper, context?.timeframes?.confluence);
      credit = 'calculated rules, no AI';
      ruleBased = true;
      warnings.push('The AI services are busy, so this is a simpler summary of the calculated figures. Try again in a few minutes for a full read.');
    }

    if (!snap && image) warnings.push('No live candles were available for this market, so this read rests mainly on the image.');
    if (!snap && !image) warnings.push('No candle feed for this market, so this read uses price, news and company figures only and gives no levels.');
    if (price && reading?.lastPrice && Math.abs(reading.lastPrice / price - 1) > 0.03)
      warnings.push('The price in your image differs from the live price by more than 3%. The screenshot may be old or of another market.');
    if (!snap && !image) analysis = { ...analysis, trigger: null, target: null, invalidation: null };

    if (second) {
      const agrees = second.value.bias === analysis.bias;
      credit += agrees ? `; ${second.provider} independently agreed` : `; ${second.provider} disagreed`;
      if (!agrees) {
        analysis = { ...analysis, confidence: 'low' };
        warnings.push(`Second opinion: ${second.provider} read the same evidence as ${second.value.bias}. Treat this market as unclear.`);
      }
    }
    const quality = planQuality(analysis);
    const weak = qualityWarning(quality);
    if (weak) {
      analysis = { ...analysis, confidence: 'low' };
      warnings.push(weak);
    }
    const result = {
      analysis,
      quality,
      ruleBased,
      reading,
      warnings,
      provider: credit,
      market: market?.symbol ?? null,
      timeframe: snap ? tf : null,
      price: price ?? null,
      source: source ?? context?.latestPrice?.source ?? null,
      createdAt: candles?.at(-1)?.time ?? Math.floor(Date.now() / 1000),
    };
    if (cacheKey && !ruleBased) remember(cacheKey, result, CACHE_MS);
    return Response.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
