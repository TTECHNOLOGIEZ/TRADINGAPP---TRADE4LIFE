import type { NextConfig } from 'next';
import { securityHeaders } from './lib/headers';

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    const options = { dev: process.env.NODE_ENV !== 'production', preview: process.env.VERCEL_ENV === 'preview' };
    return [{ source: '/:path*', headers: securityHeaders(options) }];
  },
};

export default config;
