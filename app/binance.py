"""Binance REST + WebSocket access (server side)."""

import asyncio
import json
from typing import Any, Callable

import httpx
import websockets

from .config import BINANCE_REST, BINANCE_WS

_client: httpx.AsyncClient | None = None


def http() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        _client = httpx.AsyncClient(timeout=15)
    return _client


async def fetch_klines(symbol: str, interval: str, limit: int = 500) -> list[dict]:
    r = await http().get(
        f"{BINANCE_REST}/api/v3/klines",
        params={"symbol": symbol, "interval": interval, "limit": limit},
    )
    r.raise_for_status()
    return [
        {
            "time": int(k[0]) // 1000,
            "open": float(k[1]),
            "high": float(k[2]),
            "low": float(k[3]),
            "close": float(k[4]),
            "volume": float(k[5]),
        }
        for k in r.json()
    ]


async def fetch_tickers(symbols: list[str]) -> list[dict]:
    r = await http().get(
        f"{BINANCE_REST}/api/v3/ticker/24hr", params={"symbols": json.dumps(symbols, separators=(",", ":"))}
    )
    r.raise_for_status()
    return [
        {
            "symbol": t["symbol"],
            "price": float(t["lastPrice"]),
            "changePct": float(t["priceChangePercent"]),
            "high": float(t["highPrice"]),
            "low": float(t["lowPrice"]),
            "quoteVolume": float(t["quoteVolume"]),
        }
        for t in r.json()
    ]


async def stream_mini_tickers(on_batch: Callable[[list[dict]], Any]) -> None:
    """Reconnecting !miniTicker@arr consumer; calls on_batch with parsed tickers."""
    url = f"{BINANCE_WS}/!miniTicker@arr"
    while True:
        try:
            async with websockets.connect(url, ping_interval=20) as ws:
                async for raw in ws:
                    data = json.loads(raw)
                    if not isinstance(data, list):
                        continue
                    batch = []
                    for t in data:
                        try:
                            price, opn = float(t["c"]), float(t["o"])
                            if price <= 0 or opn <= 0:
                                continue
                            batch.append(
                                {
                                    "symbol": t["s"],
                                    "price": price,
                                    "changePct": (price - opn) / opn * 100,
                                    "high": float(t["h"]),
                                    "low": float(t["l"]),
                                    "quoteVolume": float(t["q"]),
                                }
                            )
                        except (KeyError, ValueError):
                            continue
                    if batch:
                        result = on_batch(batch)
                        if asyncio.iscoroutine(result):
                            await result
        except Exception:
            await asyncio.sleep(3)
