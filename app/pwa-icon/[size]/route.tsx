import { ImageResponse } from 'next/og';
import { iconArt } from '@/lib/iconArt';

export const dynamicParams = false;
export const generateStaticParams = () => [{ size: '192' }, { size: '512' }];

export async function GET(_: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = Number((await params).size) === 512 ? 512 : 192;
  return new ImageResponse(iconArt(size), { width: size, height: size });
}
