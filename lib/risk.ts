// Server-only: the risk officer. Pure code, no I/O. It can veto any entry, and the model cannot override it.
// Tightening a limit takes effect at once. Loosening waits 24 hours, so a bad day cannot be undone in a hurry.
// Exits are never sent here: closing a position is always allowed.

export type Limits = {
  riskPerTradePct: number; // share of equity at risk on one trade
  dailyStopPct: number; // loss from the start of the day that stops new entries
  haltDrawdownPct: number; // loss from peak equity that halts new entries
  maxOpenPositions: number;
  maxLeverage: number; // notional value as a multiple of equity
  maxStaleBars: number; // candles of data age allowed
  earningsBlackoutDays: number; // no new stock entry this close to earnings
};

export const DEFAULT\_LIMITS: Limits = {
  riskPerTradePct: 1,
  dailyStopPct: 3,
  haltDrawdownPct: 10,
  maxOpenPositions: 5,
  maxLeverage: 1,
  maxStaleBars: 2,
  earningsBlackoutDays: 2,
};

/\*\* For each limit: is a higher number looser (true) or stricter (false)? \*/
const higherIsLooser: Record<keyof Limits, boolean> = {
  riskPerTradePct: true,
  dailyStopPct: true,
  haltDrawdownPct: true,
  maxOpenPositions: true,
  maxLeverage: true,
  maxStaleBars: true,
  earningsBlackoutDays: false,
};

export const LOOSEN\_DELAY\_MS = 24 \* 60 \* 60 \* 1000;

export type Position = { symbol: string; side: 'long' | 'short'; unrealizedPnl: number };

export type RiskState = {
  equity: number;
  peakEquity: number;
  startOfDayEquity: number;
  positions: Position\[\];
  killSwitch: 'off' | 'stop-new' | 'close-all';
  limits: Limits;
  pending: { changes: Partial<Limits>; effectiveAt: number } | null;
};

export type Order = {
  symbol: string;
  kind: 'crypto' | 'stock' | 'fx';
  side: 'buy' | 'sell';
  entry: number;
  stop: number;
  dataAgeBars: number;
  daysToEarnings?: number | null;
};

export type Verdict =
  | { approved: true; quantity: number; cappedByLeverage: boolean }
  | { approved: false; reasons: string\[\] };

const pct = (loss: number, base: number) =&gt; (base &gt; 0 ? (loss / base) \* 100 : 0);

/\*\* Applies loosened limits whose 24-hour wait has passed. \*/
export function applyDue(state: RiskState, now: number): RiskState {
  if (!state.pending || now &lt; state.pending.effectiveAt) return state;
  return { ...state, limits: { ...state.limits, ...state.pending.changes } as Limits, pending: null };
}

/\*\*

- Tightenings apply at once. Loosenings are queued for 24 hours. A newer request restarts the wait for
- any loosening still queued, which is the conservative choice. A tightening cancels a queued loosening of the same limit.
 \*/
export function requestLimits(state: RiskState, changes: Partial<Limits>, now: number): RiskState {
  const immediate: Record<string, number> = {};
  const deferred: Record<string, number> = { ...((state.pending?.changes ?? {}) as Record<string, number>) };
  for (const key of Object.keys(changes) as (keyof Limits)\[\]) {
 const next = changes\[key\];
 if (next === undefined) continue;
 const current = state.limits\[key\];
 const loosening = higherIsLooser\[key\] ? next &gt; current : next &lt; current;
 if (loosening) {
   deferred\[key\] = next;
 } else {
   immediate\[key\] = next;
   delete deferred\[key\];
 }
  }
  const limits = { ...state.limits, ...immediate } as Limits;
  const hasDeferred = Object.keys(deferred).length &gt; 0;
  return {
 ...state,
 limits,
 pending: hasDeferred ? { changes: deferred as Partial<Limits>, effectiveAt: now + LOOSEN\_DELAY\_MS } : null,
  };
}

/\*\* Reviews a new entry or an add to a position. Every reason that applies is returned, not just the first. \*/
export function reviewEntry(order: Order, state: RiskState, now: number): Verdict {
  const limits = applyDue(state, now).limits;
  const reasons: string\[\] = \[\];

  if (state.killSwitch !== 'off') reasons.push('kill-switch');
  if (!(state.equity &gt; 0)) reasons.push('no-equity');
  if (pct(state.peakEquity - state.equity, state.peakEquity) &gt;= limits.haltDrawdownPct) reasons.push('drawdown-halt');
  if (pct(state.startOfDayEquity - state.equity, state.startOfDayEquity) &gt;= limits.dailyStopPct) reasons.push('daily-stop');
  if (order.dataAgeBars &gt; limits.maxStaleBars) reasons.push('stale-data');
  if (order.kind === 'stock' &amp;&amp; order.daysToEarnings != null &amp;&amp; Math.abs(order.daysToEarnings) &lt;= limits.earningsBlackoutDays) {
    reasons.push('earnings-blackout');
  }
  const stopOnWrongSide = order.side === 'buy' ? !(order.stop &lt; order.entry) : !(order.stop &gt; order.entry);
  if (!(order.entry &gt; 0) || stopOnWrongSide) reasons.push('invalid-stop');

  const existing = state.positions.find((p) =&gt; p.symbol === order.symbol);
  if (existing) {
    if (existing.unrealizedPnl &lt; 0) reasons.push('adding-to-loser');
  } else if (state.positions.length &gt;= limits.maxOpenPositions) {
    reasons.push('max-positions');
  }

  if (reasons.length &gt; 0) return { approved: false, reasons };

  const riskAmount = (state.equity \* limits.riskPerTradePct) / 100;
  let quantity = riskAmount / Math.abs(order.entry - order.stop);
  const maxNotional = state.equity \* limits.maxLeverage;
  let cappedByLeverage = false;
  if (quantity \* order.entry &gt; maxNotional) {
    quantity = maxNotional / order.entry;
    cappedByLeverage = true;
  }
  if (!(quantity &gt; 0)) return { approved: false, reasons: \['size-zero'\] };
  return { approved: true, quantity, cappedByLeverage };
}