import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'AI Workspace', description: 'Chat with live market context, keep plans and notes side by side.', alternates: { canonical: '/workspace' } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
