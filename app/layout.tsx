import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/inter';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './globals.css';
import Nav from '@/components/Nav';

const description = 'Live charts, data-grounded market reads and paper trading. Educational, not financial advice.';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://trade4life.vercel.app'),
  title: { default: 'Trade4Life · Read the market. Keep score.', template: '%s · Trade4Life' },
  description,
  applicationName: 'Trade4Life',
  openGraph: { type: 'website', siteName: 'Trade4Life', title: 'Trade4Life · Read the market. Keep score.', description },
  twitter: { card: 'summary_large_image' },
};
export const viewport: Viewport = { themeColor: '#0a1411' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body>
        <a href="#main" className="skip">Skip to content</a>
        <Nav />
        <main id="main">{children}</main>
        <footer>
          Trade4Life is for education and practice. It is not financial advice, and no analysis here can promise a result. Trading can
          lose you money. Prices may be delayed.
        </footer>
      </body>
    </html>
  );
}
