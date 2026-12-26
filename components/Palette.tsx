'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { MARKETS, resolveMarket } from '@/lib/markets';

export const PALETTE_EVENT = 't4l:palette';

const PAGES: [string, string][] = [
  ['/', 'Desk'],
  ['/workspace', 'AI Workspace'],
  ['/tools', 'Trader Tools: alerts, screener, sessions'],
  ['/chart-lab', 'Chart Lab: read a screenshot'],
  ['/journal', 'Journal'],
  ['/replay', 'Replay'],
  ['/risk', 'Risk calculator'],
  ['/scorecard', 'Scorecard'],
];

/** Ctrl or Cmd + K: jump to any page or market. */
export default function Palette() {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);

  useEffect(() => {
    const open = () => {
      if (dialog.current?.open) return;
      setQuery('');
      setAt(0);
      dialog.current?.showModal();
    };
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (dialog.current?.open) dialog.current.close();
        else open();
      }
    };
    window.addEventListener('keydown', key);
    window.addEventListener(PALETTE_EVENT, open);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener(PALETTE_EVENT, open);
    };
  }, []);

  const all = [...PAGES, ...MARKETS.map((m): [string, string] => [`/market/${m.symbol}`, `${m.symbol} · ${m.name}`])];
  const needle = query.trim().toLowerCase();
  const found = all.filter(([, label]) => label.toLowerCase().includes(needle));
  const typed = resolveMarket(query);
  if (!found.length && typed) found.push([`/market/${typed.symbol}`, `${typed.symbol} · ${typed.name}`]);

  const go = (href: string) => {
    dialog.current?.close();
    router.push(href);
  };

  return (
    <dialog ref={dialog} className="palette" aria-label="Go to a page or market" onClick={(e) => e.target === dialog.current && dialog.current.close()}>
      <input
        autoFocus
        value={query}
        placeholder="Go to a page or symbol…"
        aria-label="Search pages and markets"
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setAt((n) => (n + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % (found.length || 1));
          }
          if (e.key === 'Enter' && found[at]) go(found[at][0]);
        }}
      />
      <ul>
        {found.map(([href, label], i) => (
          <li key={href}>
            <button type="button" aria-current={i === at ? 'true' : undefined} ref={(el) => void (i === at && el?.scrollIntoView({ block: 'nearest' }))} onClick={() => go(href)}>
              {label}
            </button>
          </li>
        ))}
        {!found.length && <li className="note">Nothing matches that.</li>}
      </ul>
    </dialog>
  );
}
