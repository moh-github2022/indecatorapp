"""TradeScope — FastAPI application: market data API, alert engine, Gemini chat, static UI."""

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import alerts, binance, gemini
from .config import PORT
from .indicators import bollinger, ema, last, macd, rsi
from .state import MARKET, UI_CLIENTS, UI_LOCK, broadcast_ui


@asynccontextmanager
async def lifespan(app: FastAPI):
    await alerts.load()
    tasks = [
        asyncio.create_task(binance.stream_mini_tickers(_ingest_tickers)),
        asyncio.create_task(alerts.alert_engine()),
        asyncio.create_task(alerts.rsi_task()),
    ]
    yield
    for t in tasks:
        t.cancel()


def _ingest_tickers(batch: list[dict]) -> None:
    for t in batch:
        MARKET[t["symbol"]] = t


app = FastAPI(title="TradeScope", lifespan=lifespan)


# ---------- market data ----------

class Analysis(BaseModel):
    symbol: str
    interval: str
    price: float | None = None
    rsi: float | None = None
    macd: float | None = None
    macd_signal: float | None = None
    ema20: float | None = None
    ema50: float | None = None
    bb_upper: float | None = None
    bb_lower: float | None = None
    swing_high: float | None = None
    swing_low: float | None = None
    candles: int = 0


@app.get("/api/health")
async def health():
    from .config import GEMINI_API_KEY, GEMINI_MODEL

    return {"ok": True, "geminiConfigured": bool(GEMINI_API_KEY), "model": GEMINI_MODEL}


@app.get("/api/klines")
async def get_klines(symbol: str, interval: str = "1h", limit: int = 500):
    try:
        return await binance.fetch_klines(symbol.upper(), interval, min(limit, 1000))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to load klines: {e}")


@app.get("/api/tickers")
async def get_tickers(symbols: str):
    syms = [s.strip().upper() for s in symbols.split(",") if s.strip()]
    if not syms:
        return []
    try:
        return await binance.fetch_tickers(syms)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to load tickers: {e}")


@app.get("/api/analysis", response_model=Analysis)
async def get_analysis(symbol: str, interval: str = "1h"):
    try:
        candles = await binance.fetch_klines(symbol.upper(), interval, 500)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to load klines: {e}")
    closes = [c["close"] for c in candles]
    recent = candles[-60:]
    m = macd(closes)
    b = bollinger(closes)
    return {
        "symbol": symbol.upper(),
        "interval": interval,
        "price": closes[-1] if closes else None,
        "rsi": last(rsi(closes, 14)),
        "macd": last(m["macd"]),
        "macd_signal": last(m["signal"]),
        "ema20": last(ema(closes, 20)),
        "ema50": last(ema(closes, 50)),
        "bb_upper": last(b["upper"]),
        "bb_lower": last(b["lower"]),
        "swing_high": max(c["high"] for c in recent) if recent else None,
        "swing_low": min(c["low"] for c in recent) if recent else None,
        "candles": len(candles),
    }


# ---------- alerts ----------

class AlertIn(BaseModel):
    symbol: str
    type: str = Field(pattern="^(price_above|price_below|pct_change_above|pct_change_below|rsi_above|rsi_below)$")
    value: float
    note: str | None = None
    interval: str = "1h"


@app.get("/api/alerts")
async def get_alerts():
    return await alerts.list_alerts()


@app.post("/api/alerts")
async def post_alert(a: AlertIn):
    if a.type.startswith("rsi") and not (0 < a.value < 100):
        raise HTTPException(status_code=400, detail="RSI threshold must be between 0 and 100")
    return await alerts.add_alert(a.symbol, a.type, a.value, a.note, a.interval)


@app.delete("/api/alerts/{alert_id}")
async def delete_alert(alert_id: str):
    if not await alerts.remove_alert(alert_id):
        raise HTTPException(status_code=404, detail="Alert not found")
    return {"ok": True}


@app.post("/api/alerts/{alert_id}/rearm")
async def rearm(alert_id: str):
    a = await alerts.rearm_alert(alert_id)
    if a is None:
        raise HTTPException(status_code=404, detail="Alert not found")
    return a


@app.delete("/api/alerts")
async def delete_triggered():
    return {"removed": await alerts.clear_triggered()}


# ---------- gemini chat ----------

class ChatMessage(BaseModel):
    role: str = Field(pattern="^(user|model)$")
    text: str
    image: str | None = None


class ChatIn(BaseModel):
    messages: list[ChatMessage]


@app.post("/api/chat")
async def chat(body: ChatIn, x_gemini_key: str | None = Header(default=None)):
    try:
        text = await gemini.chat([m.model_dump() for m in body.messages], x_gemini_key)
        return {"text": text}
    except gemini.MissingKeyError as e:
        return JSONResponse(status_code=400, content={"error": str(e)})
    except Exception as e:
        return JSONResponse(status_code=502, content={"error": str(e)})


# ---------- UI websocket ----------

@app.websocket("/ws/ui")
async def ws_ui(ws: WebSocket):
    await ws.accept()
    async with UI_LOCK:
        UI_CLIENTS.add(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        async with UI_LOCK:
            UI_CLIENTS.discard(ws)


# ---------- static frontend ----------

app.mount("/", StaticFiles(directory="static", html=True), name="static")


def run() -> None:
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=PORT)
