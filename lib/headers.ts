/**
 * Security headers. Next.js adds inline bootstrap scripts, so scripts allow 'unsafe-inline';
 * a nonce would force every page to render on each request.
 */
export function securityHeaders({ dev = false, preview = false } = {}) {
  const live = preview ? ' https://vercel.live' : '';
  const tradingView = 'https://s3.tradingview.com';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''} ${tradingView}${live}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${preview ? ' https://vercel.live https://vercel.com' : ''}`,
    "font-src 'self'",
    `connect-src 'self' wss://ws-feed.exchange.coinbase.com${dev ? ' ws:' : ''}${preview ? ' https://vercel.live wss://ws-us3.pusher.com' : ''}`,
    `frame-src https://www.tradingview-widget.com https://s.tradingview.com https://www.tradingview.com${live}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  return [
    { key: 'Content-Security-Policy', value: csp },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  ];
}
