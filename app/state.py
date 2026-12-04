"""Shared in-memory state for market data and connected UI clients."""

import asyncio
import json
from typing import Any

# symbol -> latest ticker dict from the mini-ticker stream
MARKET: dict[str, dict] = {}

# (symbol, interval) -> latest RSI(14) value, refreshed by the RSI task
RSI_STATE: dict[tuple[str, str], float | None] = {}

UI_CLIENTS: set[Any] = set()
UI_LOCK = asyncio.Lock()


async def broadcast_ui(payload: dict) -> None:
    async with UI_LOCK:
        clients = list(UI_CLIENTS)
    message = json.dumps(payload)
    for ws in clients:
        try:
            await ws.send_text(message)
        except Exception:
            async with UI_LOCK:
                UI_CLIENTS.discard(ws)
