import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(cors());
app.use(express.json({ limit: '15mb' }));

const SYSTEM_INSTRUCTION = `You are TradeScope AI, an expert technical analyst embedded in a live trading dashboard.
You receive market snapshots (symbol, timeframe, price, indicators like RSI, MACD, EMA, Bollinger Bands, volume)
and optionally a screenshot of the user's candlestick chart.

Guidelines:
- Be concise and structured. Use short sections like *Trend*, *Momentum*, *Key Levels*, *Scenario*, *Risk*.
- Reference concrete numbers from the provided data (support/resistance, RSI levels, EMA crossovers, volume spikes).
- If a chart image is provided, describe what you actually see (candle patterns, gaps, trend channels) before concluding.
- Always end with a one-line risk note. Never guarantee outcomes; this is educational analysis, not financial advice.
- If the user asks something unrelated to markets, answer helpfully but briefly.`;

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    model: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  });
});

app.post('/api/chat', async (req, res) => {
  const key = req.get('x-gemini-key') || process.env.GEMINI_API_KEY;
  if (!key) {
    return res.status(400).json({
      error:
        'Missing Gemini API key. Set GEMINI_API_KEY in .env, or paste a key in the chat Settings (gear icon). Get one free at https://aistudio.google.com/apikey',
    });
  }
  const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
  const { messages } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages[] is required' });
  }

  const contents = messages.slice(-14).map((m) => {
    const parts = [{ text: String(m.text || '') }];
    if (m.image) {
      parts.push({
        inline_data: { mime_type: 'image/png', data: String(m.image) },
      });
    }
    return { role: m.role === 'model' ? 'model' : 'user', parts };
  });

  try {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents,
          systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
          generationConfig: { temperature: 0.4, maxOutputTokens: 1400 },
        }),
      }
    );
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = data?.error?.message || `Gemini API error (${r.status})`;
      return res.status(r.status).json({ error: msg });
    }
    const text =
      data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    if (!text) return res.status(502).json({ error: 'Empty response from Gemini' });
    res.json({ text });
  } catch (e) {
    res.status(502).json({ error: `Gemini request failed: ${e.message}` });
  }
});

app.use(express.static(path.join(__dirname, '..', 'dist')));
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, '..', 'dist', 'index.html'));
});

const port = process.env.PORT || 8787;
app.listen(port, () => {
  console.log(`TradeScope server on http://localhost:${port}`);
});
