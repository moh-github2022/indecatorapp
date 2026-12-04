import { useCallback, useMemo, useRef, useState } from 'react';
import type { IChartApi } from 'lightweight-charts';
import TopBar from './components/TopBar';
import Watchlist from './components/Watchlist';
import AlertsPanel from './components/AlertsPanel';
import ChatPanel from './components/ChatPanel';
import Chart from './components/Chart';
import { useKlineStream, useTickers } from './hooks/useMarket';
import { formatPrice, useAlerts } from './hooks/useAlerts';
import { bollinger, ema, macd, rsi } from './lib/indicators';
import { ALERT_LABELS, DEFAULT_WATCHLIST, type ChatMsg, type Interval } from './types';

const LS = {
  watchlist: 'tradescope.watchlist.v1',
  symbol: 'tradescope.symbol.v1',
  interval: 'tradescope.interval.v1',
  geminiKey: 'tradescope.gemini_key.v1',
  sound: 'tradescope.sound.v1',
};

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [symbol, setSymbol] = useState(() => loadJSON(LS.symbol, 'BTCUSDT'));
  const [interval, setInterval_] = useState<Interval>(() => loadJSON(LS.interval, '1h'));
  const [watchlist, setWatchlist] = useState<string[]>(() =>
    loadJSON(LS.watchlist, DEFAULT_WATCHLIST)
  );
  const [soundOn, setSoundOn] = useState(() => loadJSON(LS.sound, true));
  const [notificationsOn, setNotificationsOn] = useState(
    () => typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const [showEma, setShowEma] = useState(true);
  const [showBollinger, setShowBollinger] = useState(false);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);
  const [geminiKey, setGeminiKey] = useState(() => loadJSON(LS.geminiKey, ''));
  const [serverHasKey, setServerHasKey] = useState(false);

  const chartRef = useRef<IChartApi | null>(null);
  const { candles, loading, error } = useKlineStream(symbol, interval);
  const allSymbols = useMemo(
    () => Array.from(new Set([...watchlist, symbol])),
    [watchlist, symbol]
  );
  const tickers = useTickers(allSymbols);

  const closes = useMemo(() => candles.map((c) => c.close), [candles]);
  const rsiSeries = useMemo(() => rsi(closes, 14), [closes]);
  const macdResult = useMemo(() => macd(closes), [closes]);
  const ema20 = useMemo(() => ema(closes, 20), [closes]);
  const ema50 = useMemo(() => ema(closes, 50), [closes]);
  const bb = useMemo(() => bollinger(closes, 20, 2), [closes]);

  const lastRsi = [...rsiSeries].reverse().find((v) => v != null) ?? null;
  const lastMacd = [...macdResult.macd].reverse().find((v) => v != null) ?? null;
  const lastMacdSignal = [...macdResult.signal].reverse().find((v) => v != null) ?? null;
  const lastEma20 = [...ema20].reverse().find((v) => v != null) ?? null;
  const lastEma50 = [...ema50].reverse().find((v) => v != null) ?? null;
  const lastBbUpper = [...bb.upper].reverse().find((v) => v != null) ?? null;
  const lastBbLower = [...bb.lower].reverse().find((v) => v != null) ?? null;

  // RSI available to the alert engine for symbols we currently track candles for
  const rsiBySymbol = useMemo(
    () => (lastRsi != null ? { [symbol]: lastRsi } : {}),
    [lastRsi, symbol]
  );

  const { alerts, events, addAlert, removeAlert, clearTriggered, rearm } = useAlerts(
    tickers,
    rsiBySymbol,
    soundOn
  );

  // toast when an alert fires
  const seenEvents = useRef<Set<number>>(new Set());
  for (const ev of events) {
    if (seenEvents.current.has(ev.alert.createdAt)) continue;
    seenEvents.current.add(ev.alert.createdAt);
    const id = ev.alert.createdAt;
    setToasts((prev) =>
      prev.some((t) => t.id === id)
        ? prev
        : [
            {
              id,
              text: `🔔 ${ev.alert.symbol} — ${ALERT_LABELS[ev.alert.type]} ${ev.alert.value} (now ${formatPrice(ev.price)})`,
            },
            ...prev,
          ].slice(0, 4)
    );
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 10000);
  }

  const toggleNotifications = useCallback(async () => {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      setNotificationsOn((v) => !v);
      return;
    }
    const res = await Notification.requestPermission();
    setNotificationsOn(res === 'granted');
  }, []);

  const activeTicker = tickers[symbol];

  const buildSnapshot = useCallback(() => {
    const t = tickers[symbol];
    const recent = candles.slice(-60);
    const swingHigh = recent.length ? Math.max(...recent.map((c) => c.high)) : null;
    const swingLow = recent.length ? Math.min(...recent.map((c) => c.low)) : null;
    const fmt = (v: number | null, d = 4) => (v == null ? 'n/a' : Number(v.toPrecision(6)).toString());
    return [
      `Market snapshot (live, Binance):`,
      `Symbol: ${symbol} | Timeframe: ${interval}`,
      `Last price: ${t ? formatPrice(t.price) : 'n/a'} | 24h change: ${t ? t.changePct.toFixed(2) + '%' : 'n/a'}`,
      `24h High/Low: ${t ? formatPrice(t.high) : 'n/a'} / ${t ? formatPrice(t.low) : 'n/a'}`,
      `24h Quote volume: ${t ? Math.round(t.quoteVolume).toLocaleString() : 'n/a'}`,
      `RSI(14): ${fmt(lastRsi, 2)} | MACD(12,26,9): ${fmt(lastMacd, 2)} vs signal ${fmt(lastMacdSignal, 2)}`,
      `EMA20: ${fmt(lastEma20)} | EMA50: ${fmt(lastEma50)} | Price vs EMA20: ${lastEma20 && t ? (((t.price - lastEma20) / lastEma20) * 100).toFixed(2) + '%' : 'n/a'}`,
      `Bollinger(20,2): upper ${fmt(lastBbUpper)}, lower ${fmt(lastBbLower)}`,
      `Recent ${recent.length}-bar swing high/low: ${fmt(swingHigh)} / ${fmt(swingLow)}`,
      `Candles analyzed: ${candles.length}`,
    ].join('\n');
  }, [tickers, symbol, interval, lastRsi, lastMacd, lastMacdSignal, lastEma20, lastEma50, lastBbUpper, lastBbLower, candles]);

  const sendChat = useCallback(
    async (text: string, image?: string) => {
      const userMsg: ChatMsg = { role: 'user', text, image: Boolean(image) };
      const history = [...chat, userMsg];
      setChat(history);
      setChatBusy(true);
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (geminiKey) headers['x-gemini-key'] = geminiKey;
        const r = await fetch('/api/chat', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            messages: [
              ...history.map((m) => ({ role: m.role, text: m.text, image: undefined })),
              { role: 'user', text: `${text}\n\n---\n${buildSnapshot()}`, image: image || undefined },
            ].slice(-8),
          }),
        });
        const data = await r.json().catch(() => ({}));
        setChat((prev) => [
          ...prev,
          {
            role: 'model',
            text: data.text || data.error || 'No response.',
            error: !data.text,
            image: false,
          },
        ]);
      } catch (e: any) {
        setChat((prev) => [
          ...prev,
          { role: 'model', text: `Request failed: ${e.message}`, error: true },
        ]);
      } finally {
        setChatBusy(false);
        fetch('/api/health')
          .then((r) => r.json())
          .then((h) => setServerHasKey(Boolean(h.geminiConfigured)))
          .catch(() => {});
      }
    },
    [chat, geminiKey, buildSnapshot]
  );

  const analyzeChart = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    let image: string | undefined;
    try {
      const canvas = chart.takeScreenshot();
      image = canvas.toDataURL('image/png').split(',')[1];
    } catch {
      image = undefined;
    }
    void sendChat(
      'Please analyze my current chart (screenshot attached) together with the market snapshot below. Cover trend, momentum, key levels, and risks.',
      image
    );
  }, [sendChat]);

  const headerStats = [
    { label: 'RSI(14)', value: lastRsi?.toFixed(1) ?? '—' },
    { label: 'MACD', value: lastMacd != null ? lastMacd.toPrecision(5) : '—' },
    { label: 'EMA20', value: lastEma20 ? formatPrice(lastEma20) : '—' },
    { label: 'EMA50', value: lastEma50 ? formatPrice(lastEma50) : '—' },
  ];

  return (
    <div className="app">
      <TopBar
        symbol={symbol}
        onSymbol={(s) => {
          setSymbol(s);
          localStorage.setItem(LS.symbol, JSON.stringify(s));
        }}
        interval={interval}
        onInterval={(i) => {
          setInterval_(i);
          localStorage.setItem(LS.interval, JSON.stringify(i));
        }}
        ticker={activeTicker}
        notificationsOn={notificationsOn}
        onToggleNotifications={toggleNotifications}
        soundOn={soundOn}
        onToggleSound={() => {
          setSoundOn((v) => {
            localStorage.setItem(LS.sound, JSON.stringify(!v));
            return !v;
          });
        }}
      />

      <div className="layout">
        <div className="left-col">
          <Watchlist
            symbols={watchlist}
            tickers={tickers}
            active={symbol}
            onSelect={setSymbol}
            onRemove={(s) =>
              setWatchlist((prev) => {
                const next = prev.filter((x) => x !== s);
                localStorage.setItem(LS.watchlist, JSON.stringify(next));
                return next;
              })
            }
            onAdd={(s) =>
              setWatchlist((prev) => {
                if (prev.includes(s)) return prev;
                const next = [...prev, s];
                localStorage.setItem(LS.watchlist, JSON.stringify(next));
                return next;
              })
            }
          />
          <AlertsPanel
            alerts={alerts}
            tickers={tickers}
            activeSymbol={symbol}
            activePrice={activeTicker?.price}
            onAdd={addAlert}
            onRemove={removeAlert}
            onRearm={rearm}
            onClearTriggered={clearTriggered}
          />
        </div>

        <main className="chart-col">
          <div className="chart-toolbar">
            <span className="chart-sym">{symbol.replace('USDT', '/USDT')} · {interval}</span>
            <span className={`badge ${showEma ? 'on' : ''}`} onClick={() => setShowEma((v) => !v)}>
              EMA 20/50
            </span>
            <span
              className={`badge ${showBollinger ? 'on' : ''}`}
              onClick={() => setShowBollinger((v) => !v)}
            >
              Bollinger
            </span>
            <div className="stat-strip">
              {headerStats.map((s) => (
                <span key={s.label} className="stat">
                  {s.label} <b>{s.value}</b>
                </span>
              ))}
            </div>
          </div>
          <Chart
            candles={candles}
            loading={loading}
            error={error}
            alerts={alerts}
            symbol={symbol}
            showEma={showEma}
            showBollinger={showBollinger}
            onChartReady={(c) => (chartRef.current = c)}
          />
        </main>

        <ChatPanel
          messages={chat}
          busy={chatBusy}
          onSend={(t) => void sendChat(t)}
          onAnalyzeChart={analyzeChart}
          hasKey={Boolean(geminiKey)}
          onSaveKey={(k) => {
            setGeminiKey(k);
            localStorage.setItem(LS.geminiKey, JSON.stringify(k));
          }}
          serverHasKey={serverHasKey}
        />
      </div>

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
