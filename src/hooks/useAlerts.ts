import { useCallback, useEffect, useRef, useState } from 'react';
import type { Alert, Ticker } from '../types';
import { ALERT_LABELS } from '../types';

const STORAGE_KEY = 'tradescope.alerts.v1';

function load(): Alert[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export interface AlertEvent {
  alert: Alert;
  price: number;
}

export function formatPrice(p: number): string {
  if (p >= 1000) return p.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (p >= 1) return p.toFixed(3);
  return p.toPrecision(4);
}

export function useAlerts(
  tickers: Record<string, Ticker>,
  rsiBySymbol: Record<string, number | null>,
  soundOn: boolean
) {
  const [alerts, setAlerts] = useState<Alert[]>(load);
  const [events, setEvents] = useState<AlertEvent[]>([]);
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(alerts));
  }, [alerts]);

  const audioRef = useRef<AudioContext | null>(null);
  const beep = useCallback(() => {
    if (!soundOn) return;
    try {
      audioRef.current =
        audioRef.current || new (window.AudioContext || (window as any).webkitAudioContext)();
      const ctx = audioRef.current;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.65);
    } catch {
      /* audio not available */
    }
  }, [soundOn]);

  useEffect(() => {
    const current = alertsRef.current.filter((a) => !a.triggeredAt);
    if (current.length === 0) return;

    const fired: { alert: Alert; price: number }[] = [];
    for (const a of current) {
      const t = tickers[a.symbol];
      const rsiVal = rsiBySymbol[a.symbol];
      let hit = false;
      let price: number | undefined = t?.price;

      switch (a.type) {
        case 'price_above':
          hit = price != null && price >= a.value;
          break;
        case 'price_below':
          hit = price != null && price <= a.value;
          break;
        case 'pct_change_above':
          hit = t != null && t.changePct >= a.value;
          break;
        case 'pct_change_below':
          hit = t != null && t.changePct <= a.value;
          break;
        case 'rsi_above':
          price = rsiVal ?? undefined;
          hit = rsiVal != null && rsiVal >= a.value;
          break;
        case 'rsi_below':
          price = rsiVal ?? undefined;
          hit = rsiVal != null && rsiVal <= a.value;
          break;
      }
      if (hit && price != null) fired.push({ alert: a, price });
    }

    if (fired.length === 0) return;

    const now = Date.now();
    const firedMap = new Map(fired.map((f) => [f.alert.id, f.price]));
    const ids = firedMap;
    setAlerts((prev) =>
      prev.map((a) =>
        ids.has(a.id) && !a.triggeredAt
          ? { ...a, triggeredAt: now, lastPrice: firedMap.get(a.id) }
          : a
      )
    );
    setEvents((prev) =>
      [
        ...fired.map((f) => ({ ...f, alert: { ...f.alert, triggeredAt: now } })),
        ...prev,
      ].slice(0, 30)
    );

    for (const f of fired) {
      const body = f.alert.type.startsWith('rsi')
        ? `${f.alert.symbol} RSI(14) is ${f.price.toFixed(1)} — ${ALERT_LABELS[f.alert.type]} ${f.alert.value}`
        : `${f.alert.symbol} is now ${formatPrice(f.price)} — ${ALERT_LABELS[f.alert.type]} ${f.alert.value}`;
      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification('🔔 TradeScope alert', { body, tag: f.alert.id + now });
        } catch {
          /* notification failed */
        }
      }
    }
    beep();
  }, [tickers, rsiBySymbol, beep]);

  const addAlert = useCallback((a: Omit<Alert, 'id' | 'createdAt'>) => {
    setAlerts((prev) => [{ ...a, id: crypto.randomUUID(), createdAt: Date.now() }, ...prev]);
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  const removeAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const clearTriggered = useCallback(() => {
    setAlerts((prev) => prev.filter((a) => !a.triggeredAt));
  }, []);

  const rearm = useCallback((id: string) => {
    setAlerts((prev) =>
      prev.map((a) =>
        a.id === id ? { ...a, triggeredAt: undefined, lastPrice: undefined } : a
      )
    );
  }, []);

  return { alerts, events, addAlert, removeAlert, clearTriggered, rearm };
}
