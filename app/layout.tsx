import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/inter';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './globals.css';
import './desk.css';
import { AlertWatcher } from '@/components/Alerts';
import Nav from '@/components/Nav';

export const metadata: Metadata = {
  title: { default: 'Trade4Life', template: '%s · Trade4Life' },
  description: 'Live charts, data-grounded market reads and paper trading. Educational, not financial advice.',
};
export const viewport: Viewport = { themeColor: '#0a1411' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body>
        <a href="#main" className="skip">Skip to content</a>
        <Nav />
        <main id="main">{children}</main>
        <AlertWatcher />
        <footer>
          Trade4Life is for education and practice. It is not financial advice, and no analysis here can promise a result. Trading can
          lose you money. Prices may be delayed.
        </footer>
      </body>
    </html>
  );
}
