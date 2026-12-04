import { useState } from 'react';
import type { Alert, AlertType, Ticker } from '../types';
import { ALERT_LABELS } from '../types';
import { formatPrice } from '../hooks/useAlerts';

interface Props {
  alerts: Alert[];
  tickers: Record<string, Ticker>;
  activeSymbol: string;
  activePrice?: number;
  onAdd: (a: Omit<Alert, 'id' | 'createdAt'>) => void;
  onRemove: (id: string) => void;
  onRearm: (id: string) => void;
  onClearTriggered: () => void;
}

const RSI_TYPES: AlertType[] = ['rsi_above', 'rsi_below'];

export default function AlertsPanel({
  alerts,
  tickers,
  activeSymbol,
  activePrice,
  onAdd,
  onRemove,
  onRearm,
  onClearTriggered,
}: Props) {
  const [open, setOpen] = useState(false);
  const [symbol, setSymbol] = useState(activeSymbol);
  const [type, setType] = useState<AlertType>('price_above');
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');

  const submit = () => {
    const v = Number(value);
    if (!symbol || !Number.isFinite(v) || value.trim() === '') return;
    onAdd({ symbol: symbol.toUpperCase(), type, value: v, note: note || undefined });
    setValue('');
    setNote('');
    setOpen(false);
  };

  const isRsi = RSI_TYPES.includes(type);

  return (
    <div className="alerts-panel">
      <div className="panel-title">
        Alerts{' '}
        <span className="count-badge">{alerts.filter((a) => !a.triggeredAt).length} armed</span>
        <button className="add-btn" onClick={() => setOpen((o) => !o)} title="New alert">
          {open ? '−' : '+'}
        </button>
      </div>

      {open && (
        <div className="alert-form">
          <input
            className="alert-symbol"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
            spellCheck={false}
          />
          <select value={type} onChange={(e) => setType(e.target.value as AlertType)}>
            {(Object.keys(ALERT_LABELS) as AlertType[]).map((t) => (
              <option key={t} value={t}>
                {ALERT_LABELS[t]}
              </option>
            ))}
          </select>
          <input
            className="alert-value"
            type="number"
            step="any"
            placeholder={isRsi ? '0–100' : 'Price'}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
          <div className="quick-price">
            <button type="button" onClick={() => setValue(String(activePrice ?? ''))}>
              use current
            </button>
            <span>{activePrice ? formatPrice(activePrice) : '—'}</span>
          </div>
          <input
            className="alert-note"
            placeholder="Note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button className="primary-btn" onClick={submit}>
            Arm alert
          </button>
        </div>
      )}

      <div className="alert-rows">
        {alerts.length === 0 && (
          <div className="empty-hint">
            No alerts yet. Create one to get notified on price, % change, or RSI levels.
          </div>
        )}
        {alerts.map((a) => {
          const t = tickers[a.symbol];
          const triggered = Boolean(a.triggeredAt);
          return (
            <div key={a.id} className={`alert-row ${triggered ? 'triggered' : ''}`}>
              <div className="alert-main">
                <span className="alert-sym">{a.symbol}</span>
                <span className="alert-cond">
                  {ALERT_LABELS[a.type]} <b>{a.value}</b>
                </span>
                {a.note && <span className="alert-note-text">{a.note}</span>}
              </div>
              <div className="alert-side">
                <span className={`alert-status ${triggered ? 'hit' : 'armed'}`}>
                  {triggered ? 'TRIGGERED' : t ? `now ${formatPrice(t.price)}` : 'armed'}
                </span>
                {triggered ? (
                  <button className="tiny-btn" onClick={() => onRearm(a.id)}>
                    re-arm
                  </button>
                ) : null}
                <button className="watch-x" onClick={() => onRemove(a.id)} title="Delete">
                  ×
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {alerts.some((a) => a.triggeredAt) && (
        <button className="link-btn" onClick={onClearTriggered}>
          clear triggered
        </button>
      )}
    </div>
  );
}
