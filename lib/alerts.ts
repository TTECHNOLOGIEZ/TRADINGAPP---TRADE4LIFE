export type Alert = { id: string; symbol: string; side: 'above' | 'below'; price: number };

export const ALERTS_KEY = 't4l.alerts';
export const ALERTS_EVENT = 't4l-alerts';

export const reached = (a: Alert, price: number) => (a.side === 'above' ? price >= a.price : price <= a.price);

/** The side follows from where the price is now, so an alert can never fire the moment it is set. */
export function makeAlert(symbol: string, target: number, now: number): Alert | null {
  if (!(target > 0) || !(now > 0) || target === now) return null;
  return { id: `${symbol}-${target}`, symbol, side: target > now ? 'above' : 'below', price: target };
}
