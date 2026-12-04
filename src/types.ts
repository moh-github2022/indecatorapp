export interface Candle {
  time: number; // UTC seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Interval = '1m' | '5m' | '15m' | '1h' | '4h' | '1d';

export const INTERVALS: Interval[] = ['1m', '5m', '15m', '1h', '4h', '1d'];

export type AlertType =
  | 'price_above'
  | 'price_below'
  | 'pct_change_above'
  | 'pct_change_below'
  | 'rsi_above'
  | 'rsi_below';

export interface Alert {
  id: string;
  symbol: string;
  type: AlertType;
  value: number;
  note?: string;
  createdAt: number;
  triggeredAt?: number;
  lastPrice?: number;
}

export interface Ticker {
  symbol: string;
  price: number;
  changePct: number;
  high: number;
  low: number;
  quoteVolume: number;
}

export interface ChatMsg {
  role: 'user' | 'model';
  text: string;
  image?: boolean;
  error?: boolean;
}

export const ALERT_LABELS: Record<AlertType, string> = {
  price_above: 'Price crosses above',
  price_below: 'Price crosses below',
  pct_change_above: '24h change rises above %',
  pct_change_below: '24h change falls below %',
  rsi_above: 'RSI(14) rises above',
  rsi_below: 'RSI(14) falls below',
};

export const DEFAULT_WATCHLIST = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'DOGEUSDT',
  'ADAUSDT',
  'LINKUSDT',
];
