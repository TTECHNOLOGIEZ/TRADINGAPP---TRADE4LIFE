// Market-wide crypto figures from free public feeds.
export type Mover = { symbol: string; price: number; changePct: number; volumeUsd: number };
export type Mood = { value: number; label: string; previous: number | null; time: number };
export type Pulse = { mood: Mood | null; markets: Mover[] };

const MIN_VOLUME = 1_000_000;

/** US dollar pairs with real trading volume, biggest first. Pegged coins are left out: they are not meant to move. */
export function toMarkets(raw: Record<string, any>): Mover[] {
  return Object.entries(raw)
    .flatMap(([symbol, value]) => {
      const s = value?.stats_24hour;
      const [price, open, volume] = [Number(s?.last), Number(s?.open), Number(s?.volume)];
      if (!symbol.endsWith('-USD') || !(price > 0) || !(open > 0)) return [];
      const changePct = ((price - open) / open) * 100;
      const pegged = Math.abs(price - 1) < 0.02 && Math.abs(changePct) < 0.5;
      const volumeUsd = volume * price;
      return pegged || !(volumeUsd >= MIN_VOLUME) ? [] : [{ symbol, price, changePct, volumeUsd }];
    })
    .sort((a, b) => b.volumeUsd - a.volumeUsd);
}

export function toMood(raw: any): Mood | null {
  const [now, before] = raw?.data ?? [];
  const value = Number(now?.value);
  if (!now || !(value >= 0 && value <= 100)) return null;
  return { value, label: String(now.value_classification), previous: before ? Number(before.value) : null, time: Number(now.timestamp) };
}
