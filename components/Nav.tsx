'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { resolveMarket } from '@/lib/markets';

const LINKS: [string, string][] = [
  ['/', 'Desk'],
  ['/markets', 'Markets'],
  ['/chart-lab', 'Chart Lab'],
  ['/journal', 'Journal'],
  ['/replay', 'Replay'],
  ['/risk', 'Risk'],
  ['/scorecard', 'Scorecard'],
];

// A single market page (/market/BTC-USD) belongs under Markets.
const isCurrent = (href: string, path: string) =>
  href === '/' ? path === '/' : path.startsWith(href) || (href === '/markets' && path.startsWith('/market/'));

export default function Nav() {
  const path = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [invalid, setInvalid] = useState(false);

  return (
    <header className="nav">
      <Link href="/" className="brand">
        Trade<em>4</em>Life
      </Link>
      <nav aria-label="Main">
        {LINKS.map(([href, label]) => (
          <Link key={href} href={href} aria-current={isCurrent(href, path) ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const market = resolveMarket(query);
          if (!market) return setInvalid(true);
          setQuery('');
          router.push(`/market/${market.symbol}`);
        }}
      >
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setInvalid(false);
          }}
          placeholder="Symbol: BTC, AAPL, EURUSD"
          aria-label="Find a market by symbol"
          aria-invalid={invalid}
        />
      </form>
    </header>
  );
}
