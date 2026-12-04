import { useEffect, useRef, useState } from 'react';
import type { Candle, Interval, Ticker } from '../types';
import { connectKline, connectMiniTickers, fetchKlines, fetchTickers } from '../lib/binance';

/** Live candles for the active symbol/interval: REST seed + WebSocket updates. */
export function useKlineStream(symbol: string, interval: Interval) {
  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    setCandles([]);

    fetchKlines(symbol, interval, 500)
      .then((rows) => {
        if (!alive) return;
        setCandles(rows);
        setLoading(false);
      })
      .catch((e) => {
        if (!alive) return;
        setError(e.message || 'Failed to load candles');
        setLoading(false);
      });

    const stopWs = connectKline(symbol, interval, (candle) => {
      if (!alive) return;
      setCandles((prev) => {
        if (prev.length === 0) return [candle];
        const last = prev[prev.length - 1];
        if (candle.time === last.time) {
          const next = prev.slice();
          next[next.length - 1] = candle;
          return next;
        }
        if (candle.time > last.time) {
          const next = prev.length >= 500 ? prev.slice(1) : prev.slice();
          next.push(candle);
          return next;
        }
        return prev;
      });
    });

    return () => {
      alive = false;
      stopWs();
    };
  }, [symbol, interval]);

  return { candles, loading, error };
}

/** Watchlist tickers: REST poll + live mini-ticker stream for everything on Binance. */
export function useTickers(symbols: string[]) {
  const [tickers, setTickers] = useState<Record<string, Ticker>>({});
  const latest = useRef<Record<string, Ticker>>({});
  const symKey = symbols.join(',');

  useEffect(() => {
    let alive = true;

    const poll = () => {
      fetchTickers(symKey.split(','))
        .then((rows) => {
          if (!alive) return;
          setTickers((prev) => {
            const next = { ...prev };
            for (const t of rows) next[t.symbol] = t;
            return next;
          });
        })
        .catch(() => {});
    };
    poll();
    const iv = setInterval(poll, 20000);

    const stopWs = connectMiniTickers((t) => {
      latest.current[t.symbol] = t;
    });

    // batch stream updates into state ~4x/sec to avoid re-render storms
    const flush = setInterval(() => {
      if (!alive) return;
      const updates = latest.current;
      latest.current = {};
      if (Object.keys(updates).length === 0) return;
      setTickers((prev) => ({ ...prev, ...updates }));
    }, 250);

    return () => {
      alive = false;
      clearInterval(iv);
      clearInterval(flush);
      stopWs();
    };
  }, [symKey]);

  return tickers;
}
