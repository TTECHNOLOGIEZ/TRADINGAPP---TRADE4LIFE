'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ALERTS_EVENT, ALERTS_KEY, makeAlert, reached, type Alert } from '@/lib/alerts';
import type { Quote } from '@/lib/data';
import { formatPrice } from '@/lib/indicators';
import { useApi } from '@/lib/useApi';
import { read, write } from '@/lib/useStored';

const load = () => read<Alert[]>(ALERTS_KEY, []);
function store(alerts: Alert[]) {
  write(ALERTS_KEY, alerts);
  window.dispatchEvent(new Event(ALERTS_EVENT));
}

/** Lives in the layout: checks saved alerts once a minute while the site is open. */
export function AlertWatcher() {
  const [fired, setFired] = useState<(Alert & { at: number })[]>([]);

  useEffect(() => {
    const check = async () => {
      for (const symbol of new Set(load().map((a) => a.symbol))) {
        try {
          const res = await fetch(`/api/quote?symbol=${symbol}`);
          if (!res.ok) continue;
          const { price } = (await res.json()) as Quote;
          const hits = load().filter((a) => a.symbol === symbol && reached(a, price));
          if (hits.length === 0) continue;
          store(load().filter((a) => !hits.some((h) => h.id === a.id)));
          setFired((all) => [...hits.map((h) => ({ ...h, at: price })), ...all].slice(0, 4));
          if ('Notification' in window && Notification.permission === 'granted')
            for (const h of hits) {
              try {
                new Notification(`${h.symbol} is ${h.side} ${formatPrice(h.price)}`, { body: `Now ${formatPrice(price)}` });
              } catch {
                // Some phones only allow notifications from a service worker; the on-page message still shows.
              }
            }
        } catch {
          // Offline: try again next minute.
        }
      }
    };
    check();
    const timer = setInterval(check, 60000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="toasts" role="status">
      {fired.map((a) => (
        <div className="toast" key={a.id}>
          <Link href={`/market/${a.symbol}`}>{a.symbol} went {a.side} {formatPrice(a.price)}</Link>
          <span className="note">Now {formatPrice(a.at)}. Check your plan before acting.</span>
          <button className="link" onClick={() => setFired((all) => all.filter((x) => x.id !== a.id))}>Dismiss</button>
        </div>
      ))}
    </div>
  );
}

export function AlertForm({ symbol }: { symbol: string }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [bad, setBad] = useState(false);
  const { data: quote } = useApi<Quote>(`/api/quote?symbol=${symbol}`, 60000);

  useEffect(() => {
    const sync = () => setAlerts(load().filter((a) => a.symbol === symbol));
    sync();
    window.addEventListener(ALERTS_EVENT, sync);
    return () => window.removeEventListener(ALERTS_EVENT, sync);
  }, [symbol]);

  return (
    <section className="panel alerts">
      <h2>Price alerts</h2>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          const alert = quote && makeAlert(symbol, Number(new FormData(e.currentTarget).get('price')), quote.price);
          if (!alert) return setBad(true);
          setBad(false);
          store([alert, ...load().filter((a) => a.id !== alert.id)].slice(0, 20));
          e.currentTarget.reset();
          if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
        }}
      >
        <input name="price" type="number" step="any" min="0" required aria-label={`Alert price for ${symbol}`} placeholder={quote ? `Now ${formatPrice(quote.price)}` : 'Price'} />
        <button disabled={!quote}>Set alert</button>
      </form>
      {bad && <p className="alert">Enter a price different from the current one.</p>}
      <ul className="news">
        {alerts.map((a) => (
          <li key={a.id}>
            {a.side === 'above' ? 'Rises to' : 'Falls to'} {formatPrice(a.price)}{' '}
            <button className="link" onClick={() => store(load().filter((x) => x.id !== a.id))}>Remove</button>
          </li>
        ))}
      </ul>
      <p className="note">Alerts work only while Trade4Life is open in a tab.</p>
    </section>
  );
}
