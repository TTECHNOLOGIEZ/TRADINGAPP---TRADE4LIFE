import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Scorecard', description: 'Every AI call, graded against what the market did, misses included.', alternates: { canonical: '/scorecard' } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
