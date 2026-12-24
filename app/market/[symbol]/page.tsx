import { notFound } from 'next/navigation';
import { resolveMarket } from '@/lib/markets';
import MarketView from '@/components/MarketView';

export default async function Page({ params }: { params: Promise<{ symbol: string }> }) {
  const market = resolveMarket(decodeURIComponent((await params).symbol));
  if (!market) notFound();
  return <MarketView key={market.symbol} market={market} />;
}
