// Coinbase's public price stream, with reconnect and backoff. No key is needed.
export type Tick = { price: number; time: number };
export type LiveStatus = 'connecting' | 'live' | 'offline' | 'paused';

export const FEED_URL = 'wss://ws-feed.exchange.coinbase.com';
const SILENCE = 15000;

export const backoff = (attempt: number) => Math.min(30000, 1000 * 2 ** attempt);

export function parseTick(data: unknown): (Tick & { symbol: string }) | null {
  try {
    const m = JSON.parse(String(data));
    const price = Number(m.price);
    const time = Date.parse(m.time) / 1000;
    if (m.type !== 'ticker' || typeof m.product_id !== 'string' || !(price > 0) || !Number.isFinite(time)) return null;
    return { symbol: m.product_id, price, time };
  } catch {
    return null;
  }
}

type Socket = Pick<WebSocket, 'send' | 'close' | 'onopen' | 'onmessage' | 'onclose' | 'onerror'>;

export function createFeed(options: {
  symbols: string[];
  onTick: (symbol: string, tick: Tick) => void;
  onStatus: (status: LiveStatus) => void;
  connect?: () => Socket;
}) {
  const connect = options.connect ?? (() => new WebSocket(FEED_URL) as Socket);
  let socket: Socket | null = null;
  let attempt = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;

  function drop() {
    clearTimeout(retry);
    clearTimeout(watchdog);
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
    socket.close();
    socket = null;
  }

  function fail() {
    drop();
    options.onStatus('offline');
    retry = setTimeout(open, backoff(attempt++));
  }

  // Heartbeats arrive every second, so silence means a dead connection.
  function listen() {
    clearTimeout(watchdog);
    watchdog = setTimeout(fail, SILENCE);
  }

  function open() {
    drop();
    options.onStatus('connecting');
    try {
      socket = connect();
    } catch {
      return fail();
    }
    listen();
    socket.onopen = () =>
      socket?.send(JSON.stringify({ type: 'subscribe', product_ids: options.symbols, channels: ['ticker_batch', 'heartbeat'] }));
    socket.onmessage = (e) => {
      listen();
      const tick = parseTick(e.data);
      if (!tick) return;
      attempt = 0;
      options.onTick(tick.symbol, { price: tick.price, time: tick.time });
      options.onStatus('live');
    };
    socket.onclose = socket.onerror = () => fail();
  }

  return {
    start: open,
    pause() {
      drop();
      options.onStatus('paused');
    },
    stop: drop,
  };
}
