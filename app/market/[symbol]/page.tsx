import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { resolveMarket } from '@/lib/markets';
import MarketView from '@/components/MarketView';

type Props = { params: Promise<{ symbol: string }> };
const find = async (params: Props['params']) => resolveMarket(decodeURIComponent((await params).symbol));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const market = await find(params);
  if (!market) return { title: 'Market not found' };
  return {
    title: `${market.symbol} chart`,
    description: `${market.name}: chart, calculated levels and a graded, educational AI read. Paper trading only.`,
    alternates: { canonical: `/market/${market.symbol}` },
  };
}

export default async function Page({ params }: Props) {
  const market = await find(params);
  if (!market) notFound();
  return <MarketView key={market.symbol} market={market} />;
}
