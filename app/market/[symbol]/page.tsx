import { notFound } from 'next/navigation';
import { AlertForm } from '@/components/Alerts';
import MarketView from '@/components/MarketView';
import { resolveMarket } from '@/lib/markets';

export default async function Page({ params }: { params: Promise<{ symbol: string }> }) {
  const market = resolveMarket(decodeURIComponent((await params).symbol));
  if (!market) notFound();
  return (
    <>
      <MarketView key={market.symbol} market={market} />
      <AlertForm symbol={market.symbol} />
    </>
  );
}
