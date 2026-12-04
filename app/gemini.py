"""Gemini chat client."""

import httpx

from .config import GEMINI_API_KEY, GEMINI_MODEL

SYSTEM_INSTRUCTION = """You are TradeScope AI, an expert technical analyst embedded in a live trading dashboard.
You receive market snapshots (symbol, timeframe, price, indicators like RSI, MACD, EMA, Bollinger Bands, volume)
and optionally a screenshot of the user's candlestick chart.

Guidelines:
- Be concise and structured. Use short sections like *Trend*, *Momentum*, *Key Levels*, *Scenario*, *Risk*.
- Reference concrete numbers from the provided data (support/resistance, RSI levels, EMA crossovers, volume spikes).
- If a chart image is provided, describe what you actually see (candle patterns, gaps, trend channels) before concluding.
- Always end with a one-line risk note. Never guarantee outcomes; this is educational analysis, not financial advice.
- If the user asks something unrelated to markets, answer helpfully but briefly."""


class MissingKeyError(Exception):
    pass


async def chat(messages: list[dict], key_override: str | None = None) -> str:
    key = key_override or GEMINI_API_KEY
    if not key:
        raise MissingKeyError(
            "Missing Gemini API key. Set GEMINI_API_KEY in .env, or paste a key in the chat "
            "Settings. Get one free at https://aistudio.google.com/apikey"
        )

    contents = []
    for m in messages[-14:]:
        parts: list[dict] = [{"text": str(m.get("text") or "")}]
        if m.get("image"):
            parts.append({"inline_data": {"mime_type": "image/png", "data": m["image"]}})
        contents.append({"role": "model" if m.get("role") == "model" else "user", "parts": parts})

    async with httpx.AsyncClient(timeout=60) as client:
        r = await client.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent",
            params={"key": key},
            json={
                "contents": contents,
                "systemInstruction": {"parts": [{"text": SYSTEM_INSTRUCTION}]},
                "generationConfig": {"temperature": 0.4, "maxOutputTokens": 1400},
            },
        )
        data = r.json()
        if r.status_code >= 400:
            raise RuntimeError(data.get("error", {}).get("message", f"Gemini API error ({r.status_code})"))
        text = "".join(
            p.get("text", "") for p in data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
        )
        if not text:
            raise RuntimeError("Empty response from Gemini")
        return text
