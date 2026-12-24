// Judges whether a plan is worth taking, separately from whether its direction is right.
import type { Analysis } from './analysis';
import type { Confluence } from './confluence';
import type { Depth } from './depth';
import { formatPrice, type Snapshot } from './indicators';
import type { Call } from './practice';

export const QUALITY_RULES = `Judge the plan as well as the direction. Reward is |target - trigger| and risk is |trigger - invalidation|.
Place levels at real support, resistance or volatility distances from the figures supplied. Never move a level just to improve the ratio.
If the honest levels give a reward below 1.5 times the risk, answer neutral with null levels and say the setup is not worth its risk.
When the regime is ranging, be sceptical of breakouts. When relativeVolume is below 1, say that participation is weak.`;

export type Quality = { rewardRisk: number; breakEvenPct: number };

export function planQuality(a: Pick<Analysis, 'trigger' | 'target' | 'invalidation'>): Quality | null {
  if (a.trigger === null || a.target === null || a.invalidation === null) return null;
  const risk = Math.abs(a.trigger - a.invalidation);
  if (risk === 0) return null;
  const rewardRisk = Math.abs(a.target - a.trigger) / risk;
  return { rewardRisk, breakEvenPct: 100 / (1 + rewardRisk) };
}

export function qualityWarning(q: Quality | null): string | null {
  if (!q || q.rewardRisk >= 1.5) return null;
  return `Weak plan: it risks 1 to make ${q.rewardRisk.toFixed(2)}, so it must be right more than ${Math.ceil(q.breakEvenPct)}% of the time just to break even, before fees.`;
}

/** Average result per graded call in units of risk: a miss is -1, a hit is its reward-to-risk. */
export function averageR(calls: Call[]): number | null {
  const results = calls.flatMap((c) => {
    if (c.status === 'invalidated') return [-1];
    const q = c.status === 'target hit' ? planQuality(c) : null;
    return q ? [q.rewardRisk] : [];
  });
  return results.length ? results.reduce((a, b) => a + b, 0) / results.length : null;
}

/** A plain read built only from calculated figures, for when no AI provider can answer. It never gives levels. */
export function ruleRead(s: Snapshot, d: Depth, c?: Confluence): Analysis {
  const lean = c?.label === 'aligned up' ? 'up' : c?.label === 'aligned down' ? 'down' : c ? 'sideways' : s.trend;
  const bias = lean === 'up' ? 'bullish' : lean === 'down' ? 'bearish' : 'neutral';
  const reasons = [`Price is ${formatPrice(s.last)}; the trend on this timeframe is ${s.trend}.`];
  if (c) reasons.push(`Across timeframes the picture is ${c.label} (score ${c.score} of ±${c.max}).`);
  if (d.adx14 !== null) reasons.push(`Trend strength (ADX) is ${d.adx14.toFixed(0)}, which points to a ${d.regime} market.`);
  if (s.rsi14 !== null) reasons.push(`RSI is ${s.rsi14.toFixed(0)}.`);
  const against: string[] = [];
  if (s.resistance[0]) against.push(`Resistance sits overhead at ${formatPrice(s.resistance[0])}.`);
  if (s.support[0]) against.push(`Support sits below at ${formatPrice(s.support[0])}.`);
  return {
    summary: `The calculated figures lean ${bias}. This is a summary of indicators, not a judgement about news or fundamentals.`,
    bias,
    confidence: 'low',
    trigger: null,
    target: null,
    invalidation: null,
    reasons,
    counterCase: against,
    risks: ['Indicators describe past prices and can reverse without warning.'],
  };
}
