import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Position size', description: 'Work out position size and reward-to-risk before a practice trade.', alternates: { canonical: '/risk' } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
