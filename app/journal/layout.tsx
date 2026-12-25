import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Journal', description: 'Record practice trades and the reason behind each one.', alternates: { canonical: '/journal' } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
