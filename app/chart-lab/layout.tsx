import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Chart Lab', description: 'Upload a chart screenshot and get a structured, educational read.', alternates: { canonical: '/chart-lab' } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
