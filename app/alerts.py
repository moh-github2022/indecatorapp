"""Alert store (JSON-persisted) and the server-side alert engine."""

import asyncio
import json
import time
import uuid

from . import binance
from .config import ALERTS_FILE
from .indicators import last, rsi
from .state import MARKET, RSI_STATE, broadcast_ui

ALERT_LABELS = {
    "price_above": "Price crosses above",
    "price_below": "Price crosses below",
    "pct_change_above": "24h change rises above %",
    "pct_change_below": "24h change falls below %",
    "rsi_above": "RSI(14) rises above",
    "rsi_below": "RSI(14) falls below",
}

_lock = asyncio.Lock()
_alerts: list[dict] = []


async def load() -> None:
    global _alerts
    try:
        with open(ALERTS_FILE) as f:
            data = json.load(f)
        _alerts = data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        _alerts = []


async def _save() -> None:
    async with _lock:
        with open(ALERTS_FILE, "w") as f:
            json.dump(_alerts, f, indent=2)


async def list_alerts() -> list[dict]:
    return _alerts


async def add_alert(symbol: str, type_: str, value: float, note: str | None, interval: str) -> dict:
    alert = {
        "id": str(uuid.uuid4()),
        "symbol": symbol.upper(),
        "type": type_,
        "value": value,
        "note": note or None,
        "interval": interval if type_.startswith("rsi") else None,
        "createdAt": int(time.time() * 1000),
        "triggeredAt": None,
        "lastPrice": None,
    }
    _alerts.insert(0, alert)
    await _save()
    return alert


async def remove_alert(alert_id: str) -> bool:
    before = len(_alerts)
    _alerts[:] = [a for a in _alerts if a["id"] != alert_id]
    if len(_alerts) != before:
        await _save()
        return True
    return False


async def rearm_alert(alert_id: str) -> dict | None:
    for a in _alerts:
        if a["id"] == alert_id:
            a["triggeredAt"] = None
            a["lastPrice"] = None
            await _save()
            return a
    return None


async def clear_triggered() -> int:
    before = len(_alerts)
    _alerts[:] = [a for a in _alerts if not a["triggeredAt"]]
    removed = before - len(_alerts)
    if removed:
        await _save()
    return removed


def _evaluate(alert: dict) -> float | None:
    """Return the observed value if the alert fires, else None."""
    t = MARKET.get(alert["symbol"])
    if alert["type"] == "price_above":
        return t["price"] if t and t["price"] >= alert["value"] else None
    if alert["type"] == "price_below":
        return t["price"] if t and t["price"] <= alert["value"] else None
    if alert["type"] == "pct_change_above":
        return t["changePct"] if t and t["changePct"] >= alert["value"] else None
    if alert["type"] == "pct_change_below":
        return t["changePct"] if t and t["changePct"] <= alert["value"] else None
    rsi_val = RSI_STATE.get((alert["symbol"], alert["interval"] or "1h"))
    if rsi_val is None:
        return None
    if alert["type"] == "rsi_above":
        return rsi_val if rsi_val >= alert["value"] else None
    if alert["type"] == "rsi_below":
        return rsi_val if rsi_val <= alert["value"] else None
    return None


async def alert_engine() -> None:
    """Check every armed alert every 2 seconds against live data."""
    while True:
        try:
            fired = []
            for a in _alerts:
                if a["triggeredAt"]:
                    continue
                observed = _evaluate(a)
                if observed is not None:
                    a["triggeredAt"] = int(time.time() * 1000)
                    a["lastPrice"] = observed
                    fired.append(a)
            if fired:
                await _save()
                for a in fired:
                    await broadcast_ui({"event": "alert_triggered", "alert": a})
        except Exception:
            pass
        await asyncio.sleep(2)


async def rsi_task() -> None:
    """Refresh RSI(14) for each (symbol, interval) that has RSI alerts."""
    while True:
        try:
            pairs = {
                (a["symbol"], a["interval"] or "1h")
                for a in _alerts
                if a["type"].startswith("rsi") and not a["triggeredAt"]
            }
            for symbol, interval in pairs:
                try:
                    candles = await binance.fetch_klines(symbol, interval, 200)
                    closes = [c["close"] for c in candles]
                    value = last(rsi(closes, 14))
                    if value is not None:
                        RSI_STATE[(symbol, interval)] = value
                except Exception:
                    pass
        except Exception:
            pass
        await asyncio.sleep(30)
