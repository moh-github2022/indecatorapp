import { useState } from 'react';
import type { Interval, Ticker } from '../types';
import { INTERVALS } from '../types';
import { formatPrice } from '../hooks/useAlerts';

interface Props {
  symbol: string;
  onSymbol: (s: string) => void;
  interval: Interval;
  onInterval: (i: Interval) => void;
  ticker?: Ticker;
  notificationsOn: boolean;
  onToggleNotifications: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
}

export default function TopBar({
  symbol,
  onSymbol,
  interval,
  onInterval,
  ticker,
  notificationsOn,
  onToggleNotifications,
  soundOn,
  onToggleSound,
}: Props) {
  const [draft, setDraft] = useState(symbol);
  const up = (ticker?.changePct ?? 0) >= 0;

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark">▄▀▄</span> TradeScope
      </div>

      <form
        className="symbol-form"
        onSubmit={(e) => {
          e.preventDefault();
          const s = draft.trim().toUpperCase();
          if (s) onSymbol(s);
        }}
      >
        <input
          className="symbol-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value.toUpperCase())}
          placeholder="Symbol, e.g. BTCUSDT"
          spellCheck={false}
        />
      </form>

      <div className={`price-block ${up ? 'up' : 'down'}`}>
        <span className="price">{ticker ? formatPrice(ticker.price) : '—'}</span>
        <span className="change">
          {ticker ? `${up ? '+' : ''}${ticker.changePct.toFixed(2)}%` : ''}
        </span>
      </div>

      <div className="mini-stats">
        <span>24h H {ticker ? formatPrice(ticker.high) : '—'}</span>
        <span>24h L {ticker ? formatPrice(ticker.low) : '—'}</span>
        <span>
          24h Vol{' '}
          {ticker ? `${(ticker.quoteVolume / 1e6).toFixed(1)}M ${symbol.replace('USDT', '')}` : '—'}
        </span>
      </div>

      <div className="interval-bar">
        {INTERVALS.map((i) => (
          <button
            key={i}
            className={`interval-btn ${i === interval ? 'active' : ''}`}
            onClick={() => onInterval(i)}
          >
            {i}
          </button>
        ))}
      </div>

      <div className="topbar-actions">
        <button
          className={`icon-btn ${notificationsOn ? 'on' : ''}`}
          title={notificationsOn ? 'Browser notifications on' : 'Browser notifications off'}
          onClick={onToggleNotifications}
        >
          {notificationsOn ? '🔔' : '🔕'}
        </button>
        <button
          className={`icon-btn ${soundOn ? 'on' : ''}`}
          title={soundOn ? 'Alert sound on' : 'Alert sound off'}
          onClick={onToggleSound}
        >
          {soundOn ? '🔊' : '🔇'}
        </button>
      </div>
    </header>
  );
}
