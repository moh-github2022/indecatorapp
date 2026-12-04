# TradeScope (Python) 📈🤖

The **pure-Python** edition of TradeScope — a TradingView-style live dashboard with real-time charts, a server-side automated alert engine, and a Gemini-powered AI chart analyst.

No Node.js, no build step. One Python process serves everything.

## Features

- **Real-time candlestick charts** — TradingView `lightweight-charts` (CDN), candles seeded through the FastAPI Binance proxy, tick-by-tick updates via Binance WebSocket, volume histogram, EMA 20/50 + Bollinger overlays, 6 timeframes (1m → 1d)
- **Server-side alert engine (Python)** — price above/below, 24h % change, RSI(14) evaluated on live Binance mini-ticker data inside the app; triggers are pushed to the browser over WebSocket → browser notification + toast + sound; alerts persist to `alerts.json`, re-armable
- **Python indicator math** — SMA, EMA, RSI (Wilder), MACD, Bollinger in `app/indicators.py`, exposed via `GET /api/analysis`
- **Gemini AI chat analyst** — chat sidebar; 📸 sends the live chart screenshot + indicator snapshot to Gemini for structured technical analysis (key via `.env` or in-app settings)
- **Live watchlist** — any Binance spot pair with real-time prices and 24h change

## Quick start

```bash
cd tradescope-py
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env        # paste your free Gemini key: https://aistudio.google.com/apikey
python main.py
```

Open **http://127.0.0.1:8787**

> Charts, watchlist and alerts work with **no API key at all** (Binance public data). The Gemini key only powers the AI chat (also pasteable in-app via the ⚙ gear).

## API

| Endpoint | Method | Description |
| --- | --- | --- |
| `/api/health` | GET | status + Gemini configuration |
| `/api/klines` | GET | Binance candles proxy (`symbol`, `interval`, `limit`) |
| `/api/tickers` | GET | 24h tickers for `symbols` (comma-separated) |
| `/api/analysis` | GET | RSI, MACD, EMA, Bollinger, swing levels for `symbol`+`interval` |
| `/api/alerts` | GET/POST | list / create alerts |
| `/api/alerts/{id}` | DELETE | delete alert |
| `/api/alerts` | DELETE | clear triggered alerts |
| `/api/alerts/{id}/rearm` | POST | re-arm a triggered alert |
| `/api/chat` | POST | Gemini chat (`messages[]`, optional `image` base64 PNG) |
| `/ws/ui` | WS | pushes `alert_triggered` events to the browser |

## Architecture

```
main.py               entry point (uvicorn, port 8787)
app/
  main.py             FastAPI routes, lifespan tasks, static hosting
  binance.py          REST client + reconnecting mini-ticker WebSocket
  alerts.py           JSON-persisted alert store + engine + RSI refresh task
  indicators.py       SMA / EMA / RSI / MACD / Bollinger (pure Python)
  gemini.py           Gemini chat client (text + chart images)
  state.py            shared market state + UI websocket broadcasting
static/
  index.html          single-page UI (no build step)
  app.js              chart, streams, alerts UI, chat
  style.css           TradingView-dark theme
```

## Notes

- RSI alerts are evaluated on the alert's configured timeframe (default `1h`); price and %-change alerts use the live mini-ticker stream.
- Market data: Binance public spot endpoints (free, no account needed).
- **Disclaimer:** educational technical-analysis tool, not financial advice.
