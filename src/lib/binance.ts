import type { Candle, Ticker } from '../types';

const REST = 'https://api.binance.com';

export async function fetchKlines(
  symbol: string,
  interval: string,
  limit = 500
): Promise<Candle[]> {
  const r = await fetch(
    `${REST}/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`
  );
  if (!r.ok) throw new Error(`Failed to load ${symbol} klines (${r.status})`);
  const rows: unknown[][] = await r.json();
  return rows.map((k) => ({
    time: Math.floor(Number(k[0]) / 1000),
    open: Number(k[1]),
    high: Number(k[2]),
    low: Number(k[3]),
    close: Number(k[4]),
    volume: Number(k[5]),
  }));
}

export async function fetchTickers(symbols: string[]): Promise<Ticker[]> {
  const q = encodeURIComponent(JSON.stringify(symbols));
  const r = await fetch(`${REST}/api/v3/ticker/24hr?symbols=${q}`);
  if (!r.ok) throw new Error('ticker fetch failed');
  const rows: Array<Record<string, string>> = await r.json();
  return rows.map((t) => ({
    symbol: t.symbol,
    price: Number(t.lastPrice),
    changePct: Number(t.priceChangePercent),
    high: Number(t.highPrice),
    low: Number(t.lowPrice),
    quoteVolume: Number(t.quoteVolume),
  }));
}

function withReconnect(
  buildUrl: () => string,
  onData: (data: any) => void,
  label: string
): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let retry = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const open = () => {
    if (closed) return;
    ws = new WebSocket(buildUrl());
    ws.onmessage = (ev) => {
      try {
        onData(JSON.parse(ev.data));
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onclose = () => {
      if (closed) return;
      retry += 1;
      timer = setTimeout(open, Math.min(1000 * 2 ** retry, 15000));
    };
    ws.onopen = () => {
      retry = 0;
    };
    ws.onerror = () => ws?.close();
    void label;
  };
  open();

  return () => {
    closed = true;
    if (timer) clearTimeout(timer);
    ws?.close();
  };
}

/** Live mini-tickers for the whole market — feeds watchlist + alert engine. */
export function connectMiniTickers(onTick: (t: Ticker) => void): () => void {
  return withReconnect(
    () => 'wss://stream.binance.com:9443/ws/!miniTicker@arr',
    (data) => {
      if (!Array.isArray(data)) return;
      for (const t of data) {
        const price = Number(t.c);
        const open = Number(t.o);
        if (!Number.isFinite(price) || !open) continue;
        onTick({
          symbol: t.s,
          price,
          changePct: ((price - open) / open) * 100,
          high: Number(t.h),
          low: Number(t.l),
          quoteVolume: Number(t.q),
        });
      }
    },
    'miniTicker'
  );
}

/** Live kline stream for one symbol/interval. Emits the latest candle on every tick. */
export function connectKline(
  symbol: string,
  interval: string,
  onCandle: (c: Candle, closed: boolean) => void
): () => void {
  const s = symbol.toLowerCase();
  return withReconnect(
    () => `wss://stream.binance.com:9443/ws/${s}@kline_${interval}`,
    (data) => {
      if (data?.e !== 'kline') return;
      const k = data.k;
      onCandle(
        {
          time: Math.floor(k.t / 1000),
          open: Number(k.o),
          high: Number(k.h),
          low: Number(k.l),
          close: Number(k.c),
          volume: Number(k.v),
        },
        Boolean(k.x)
      );
    },
    `kline:${symbol}`
  );
}
