'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PALETTE_EVENT } from './Palette';

const LINKS: [string, string][] = [
  ['/', 'Desk'],
  ['/market/BTC-USD', 'Markets'],
  ['/workspace', 'AI Workspace'],
  ['/tools', 'Tools'],
  ['/chart-lab', 'Chart Lab'],
  ['/journal', 'Journal'],
  ['/replay', 'Replay'],
  ['/risk', 'Risk'],
  ['/scorecard', 'Scorecard'],
];
const TABS = LINKS.slice(0, 4);

const openPalette = () => window.dispatchEvent(new Event(PALETTE_EVENT));

export default function Nav() {
  const path = usePathname();
  const current = (href: string) => ((href === '/' ? path === '/' : path.startsWith(`/${href.split('/')[1]}`)) ? 'page' : undefined);
  const links = (list: [string, string][]) =>
    list.map(([href, label]) => (
      <Link key={href} href={href} aria-current={current(href)}>
        {label}
      </Link>
    ));

  return (
    <>
      <header className="nav">
        <Link href="/" className="brand">
          Trade<em>4</em>Life
        </Link>
        <nav aria-label="Main">{links(LINKS)}</nav>
        <button type="button" className="search" onClick={openPalette}>
          Find a market <kbd>Ctrl K</kbd>
        </button>
      </header>
      <nav className="tabbar" aria-label="Sections">
        {links(TABS)}
        <button type="button" onClick={openPalette}>More</button>
      </nav>
    </>
  );
}
