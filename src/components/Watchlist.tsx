import type { Ticker } from '../types';
import { formatPrice } from '../hooks/useAlerts';

interface Props {
  symbols: string[];
  tickers: Record<string, Ticker>;
  active: string;
  onSelect: (s: string) => void;
  onRemove: (s: string) => void;
  onAdd: (s: string) => void;
}

export default function Watchlist({
  symbols,
  tickers,
  active,
  onSelect,
  onRemove,
  onAdd,
}: Props) {
  return (
    <aside className="watchlist">
      <div className="panel-title">
        Watchlist
        <button
          className="add-btn"
          title="Add symbol"
          onClick={() => {
            const s = prompt('Add symbol to watchlist (e.g. SOLUSDT)');
            if (s) onAdd(s.trim().toUpperCase());
          }}
        >
          +
        </button>
      </div>
      <div className="watch-rows">
        {symbols.map((s) => {
          const t = tickers[s];
          const up = (t?.changePct ?? 0) >= 0;
          return (
            <div
              key={s}
              className={`watch-row ${s === active ? 'active' : ''}`}
              onClick={() => onSelect(s)}
            >
              <span className="watch-sym">{s.replace('USDT', '/USDT')}</span>
              <span className="watch-right">
                <span className="watch-price">{t ? formatPrice(t.price) : '—'}</span>
                <span className={`watch-chg ${up ? 'up' : 'down'}`}>
                  {t ? `${up ? '+' : ''}${t.changePct.toFixed(2)}%` : '—'}
                </span>
              </span>
              <button
                className="watch-x"
                title="Remove"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(s);
                }}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
