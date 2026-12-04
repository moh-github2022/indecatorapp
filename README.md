# TradeScope 📈🤖

A TradingView-style live trading dashboard with real-time charts, an automated alert engine, and a Gemini-powered AI chart analyst.

![stack](https://img.shields.io/badge/stack-React%20%2B%20Vite%20%2B%20Express%20%2B%20Gemini-blue)

## Features

- **Real-time candlestick charts** — TradingView's `lightweight-charts` with live Binance WebSocket data (500 candles + tick-by-tick updates), volume histogram, EMA 20/50 and Bollinger Band overlays, 6 timeframes (1m → 1d).
- **Watchlist** — live prices and 24h % change for any Binance spot pair, streamed in real time.
- **Automated alerts** — arm alerts on price crossing above/below, 24h % change, or RSI(14) levels. Triggered alerts fire **browser notifications**, an in-app toast, and a sound; alert levels are drawn directly on the chart. Alerts persist in `localStorage` and can be re-armed.
- **Gemini AI chat analyst** — chat sidebar backed by Google Gemini. "📸 Analyze chart" sends a screenshot of the live chart plus a full indicator snapshot (price, RSI, MACD, EMAs, Bollinger, swing levels, volume) for structured technical analysis.
- **Technical analysis strip** — live RSI(14), MACD(12,26,9), EMA20/50 values for the active chart.

## Quick start

```bash
npm install
cp .env.example .env      # then paste your Gemini API key (free: https://aistudio.google.com/apikey)
npm run dev               # server on :8787, client on :5173
```

Open **http://localhost:5173**.

Production:

```bash
npm run build
npm start                 # serves the built app + API on :8787
```

## Gemini API key

Two options (either works):

1. **Server-side (recommended):** set `GEMINI_API_KEY` in `.env`.
2. **Browser-side:** click the ⚙ gear in the chat panel and paste a key — it is stored only in your browser's `localStorage` and sent per-request to your own server.

## Configuration (`.env`)

| Variable         | Default              | Description                |
| ---------------- | -------------------- | -------------------------- |
| `GEMINI_API_KEY` | —                    | Google Gemini API key      |
| `GEMINI_MODEL`   | `gemini-2.0-flash`   | Any Gemini model name      |
| `PORT`           | `8787`               | API/production server port |

## Architecture

```
src/
  components/
    Chart.tsx        lightweight-charts: candles, volume, EMA/BB overlays, alert price lines
    TopBar.tsx       symbol search, live price, timeframes, notification/sound toggles
    Watchlist.tsx    live watchlist with add/remove
    AlertsPanel.tsx  alert creation + management UI
    ChatPanel.tsx    Gemini chat + chart-screenshot analysis
  hooks/
    useMarket.ts     REST seed + WebSocket kline stream, mini-ticker stream
    useAlerts.ts     alert engine: evaluation, notifications, sound, persistence
  lib/
    binance.ts       Binance REST + WebSocket clients with auto-reconnect
    indicators.ts    SMA, EMA, RSI (Wilder), MACD, Bollinger Bands
server/index.js       Express: /api/chat (Gemini proxy), static hosting
```

## Notes

- Market data comes free from Binance public endpoints (spot pairs, e.g. `BTCUSDT`). No API key needed.
- RSI alerts are evaluated for the active chart symbol/timeframe; price and %-change alerts work for any symbol in the ticker stream.
- **Disclaimer:** this is a technical-analysis tool for educational purposes, not financial advice.
