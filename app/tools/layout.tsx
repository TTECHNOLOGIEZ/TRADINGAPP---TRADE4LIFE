import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Trader Tools', description: 'Session clock, price alerts, screener, correlation and journal analytics.', alternates: { canonical: '/tools' } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
