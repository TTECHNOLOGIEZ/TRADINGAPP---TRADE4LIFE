import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Replay', description: 'Practise on recent candles one bar at a time.', alternates: { canonical: '/replay' } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
