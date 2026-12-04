const REST = 'https://api.binance.com';
const INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'];
const ALERT_LABELS = {
  price_above: 'Price crosses above',
  price_below: 'Price crosses below',
  pct_change_above: '24h change rises above %',
  pct_change_below: '24h change falls below %',
  rsi_above: 'RSI(14) rises above',
  rsi_below: 'RSI(14) falls below',
};

const LS = {
  symbol: 'tradescope.symbol.v1',
  interval: 'tradescope.interval.v1',
  watchlist: 'tradescope.watchlist.v1',
  sound: 'tradescope.sound.v1',
  geminiKey: 'tradescope.gemini_key.v1',
};

const load = (k, fallback) => {
  try {
    const raw = localStorage.getItem(k);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const state = {
  symbol: load(LS.symbol, 'BTCUSDT'),
  interval: load(LS.interval, '1h'),
  watchlist: load(LS.watchlist, ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT']),
  tickers: {},
  alerts: [],
  candles: [],
  analysis: null,
  showEma: true,
  showBb: false,
  soundOn: load(LS.sound, true),
  geminiKey: load(LS.geminiKey, ''),
  serverHasKey: false,
  chatHistory: [],
  chatBusy: false,
};

const $ = (id) => document.getElementById(id);

function formatPrice(p) {
  if (p == null) return '—';
  if (p >= 1000) return p.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (p >= 1) return p.toFixed(3);
  return p.toPrecision(4);
}

/* ---------------- chart ---------------- */

let chart, candleSeries, volumeSeries, ema20Series, ema50Series, bbUpperSeries, bbLowerSeries;
const alertPriceLines = [];

function initChart() {
  chart = LightweightCharts.createChart($('chart'), {
    layout: {
      background: { type: 'solid', color: '#131722' },
      textColor: '#b2b5be',
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif",
    },
    grid: { vertLines: { color: '#1e222d' }, horzLines: { color: '#1e222d' } },
    crosshair: { mode: 0, vertLine: { labelBackgroundColor: '#363a45' }, horzLine: { labelBackgroundColor: '#363a45' } },
    rightPriceScale: { borderColor: '#2a2e39' },
    timeScale: { borderColor: '#2a2e39', timeVisible: true, secondsVisible: false },
    autoSize: true,
  });
  candleSeries = chart.addCandlestickSeries({
    upColor: '#26a69a', downColor: '#ef5350',
    borderUpColor: '#26a69a', borderDownColor: '#ef5350',
    wickUpColor: '#26a69a', wickDownColor: '#ef5350',
  });
  volumeSeries = chart.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'vol' });
  chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.85, bottom: 0 } });
}

function toLineData(candles, values) {
  const out = [];
  for (let i = 0; i < candles.length; i++) {
    if (values[i] != null) out.push({ time: candles[i].time, value: values[i] });
  }
  return out;
}

function sma(values, period) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function emaJs(values, period) {
  const out = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function bollingerJs(closes, period = 20, mult = 2) {
  const mid = sma(closes, period);
  const upper = new Array(closes.length).fill(null);
  const lower = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const slice = closes.slice(i - period + 1, i + 1);
    const m = mid[i];
    const sd = Math.sqrt(slice.reduce((a, v) => a + (v - m) ** 2, 0) / period);
    upper[i] = m + mult * sd;
    lower[i] = m - mult * sd;
  }
  return { upper, lower };
}

function renderOverlays() {
  const candles = state.candles;
  const closes = candles.map((c) => c.close);
  if (state.showEma) {
    if (!ema20Series) {
      ema20Series = chart.addLineSeries({ color: '#42a5f5', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      ema50Series = chart.addLineSeries({ color: '#ffb74d', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    }
    ema20Series.setData(toLineData(candles, emaJs(closes, 20)));
    ema50Series.setData(toLineData(candles, emaJs(closes, 50)));
  } else if (ema20Series) {
    chart.removeSeries(ema20Series); chart.removeSeries(ema50Series);
    ema20Series = ema50Series = null;
  }
  if (state.showBb) {
    if (!bbUpperSeries) {
      bbUpperSeries = chart.addLineSeries({ color: 'rgba(174,130,255,0.7)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      bbLowerSeries = chart.addLineSeries({ color: 'rgba(174,130,255,0.7)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
    }
    const { upper, lower } = bollingerJs(closes);
    bbUpperSeries.setData(toLineData(candles, upper));
    bbLowerSeries.setData(toLineData(candles, lower));
  } else if (bbUpperSeries) {
    chart.removeSeries(bbUpperSeries); chart.removeSeries(bbLowerSeries);
    bbUpperSeries = bbLowerSeries = null;
  }
}

function renderAlertLines() {
  while (alertPriceLines.length) candleSeries.removePriceLine(alertPriceLines.pop());
  for (const a of state.alerts) {
    if (a.symbol !== state.symbol || a.triggeredAt) continue;
    if (a.type !== 'price_above' && a.type !== 'price_below') continue;
    alertPriceLines.push(
      candleSeries.createPriceLine({
        price: a.value,
        color: a.type === 'price_above' ? '#26a69a' : '#ef5350',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: `🔔 ${a.type === 'price_above' ? '≥' : '≤'} ${a.value}`,
      })
    );
  }
}

async function loadKlines() {
  $('chartOverlay').textContent = `Loading ${state.symbol}…`;
  $('chartOverlay').hidden = false;
  try {
    state.candles = await fetch(`/api/klines?symbol=${state.symbol}&interval=${state.interval}&limit=500`).then((r) => {
      if (!r.ok) throw new Error('load failed');
      return r.json();
    });
    candleSeries.setData(
      state.candles.map((c) => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close }))
    );
    volumeSeries.setData(
      state.candles.map((c) => ({
        time: c.time,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(38,166,154,0.45)' : 'rgba(239,83,80,0.45)',
      }))
    );
    renderOverlays();
    renderAlertLines();
    $('chartOverlay').hidden = true;
    refreshAnalysis();
  } catch (e) {
    $('chartOverlay').textContent = 'Failed to load candles. Is the symbol valid?';
  }
}

/* ---------------- live streams (browser -> Binance) ---------------- */

function connectKline() {
  const url = `wss://stream.binance.com:9443/ws/${state.symbol.toLowerCase()}@kline_${state.interval}`;
  const ws = new WebSocket(url);
  ws.onmessage = (ev) => {
    const data = JSON.parse(ev.data);
    if (data.e !== 'kline') return;
    const k = data.k;
    const candle = {
      time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v,
    };
    const prev = state.candles[state.candles.length - 1];
    if (prev && candle.time === prev.time) state.candles[state.candles.length - 1] = candle;
    else if (!prev || candle.time > prev.time) state.candles.push(candle);
    candleSeries.update(candle);
  };
  ws.onclose = () => setTimeout(connectKline, 3000);
}

function connectMiniTickers() {
  const ws = new WebSocket('wss://stream.binance.com:9443/ws/!miniTicker@arr');
  ws.onmessage = (ev) => {
    const arr = JSON.parse(ev.data);
    if (!Array.isArray(arr)) return;
    for (const t of arr) {
      const price = +t.c, open = +t.o;
      if (!price || !open) continue;
      state.tickers[t.s] = {
        symbol: t.s, price,
        changePct: ((price - open) / open) * 100,
        high: +t.h, low: +t.l, quoteVolume: +t.q,
      };
    }
    renderTopbar();
    renderWatchlist();
  };
  ws.onclose = () => setTimeout(connectMiniTickers, 3000);
}

/* ---------------- UI rendering ---------------- */

function renderTopbar() {
  const t = state.tickers[state.symbol];
  const block = $('priceBlock');
  if (t) {
    block.classList.toggle('up', t.changePct >= 0);
    block.classList.toggle('down', t.changePct < 0);
    $('price').textContent = formatPrice(t.price);
    $('change').textContent = `${t.changePct >= 0 ? '+' : ''}${t.changePct.toFixed(2)}%`;
    $('high').textContent = formatPrice(t.high);
    $('low').textContent = formatPrice(t.low);
    $('vol').textContent = `${(t.quoteVolume / 1e6).toFixed(1)}M`;
  }
  $('chartSym').textContent = `${state.symbol.replace('USDT', '/USDT')} · ${state.interval}`;
  $('currentPrice').textContent = t ? formatPrice(t.price) : '—';
}

function renderWatchlist() {
  $('watchRows').innerHTML = '';
  for (const s of state.watchlist) {
    const t = state.tickers[s];
    const up = (t?.changePct ?? 0) >= 0;
    const row = document.createElement('div');
    row.className = `watch-row${s === state.symbol ? ' active' : ''}`;
    row.innerHTML = `
      <span class="watch-sym">${s.replace('USDT', '/USDT')}</span>
      <span class="watch-right">
        <span class="watch-price">${t ? formatPrice(t.price) : '—'}</span>
        <span class="watch-chg ${up ? 'up' : 'down'}">${t ? `${up ? '+' : ''}${t.changePct.toFixed(2)}%` : '—'}</span>
      </span>
      <button class="watch-x" title="Remove">×</button>`;
    row.addEventListener('click', () => setSymbol(s));
    row.querySelector('.watch-x').addEventListener('click', (e) => {
      e.stopPropagation();
      state.watchlist = state.watchlist.filter((x) => x !== s);
      save(LS.watchlist, state.watchlist);
      renderWatchlist();
    });
    $('watchRows').appendChild(row);
  }
}

function renderAlerts() {
  const rows = $('alertRows');
  rows.innerHTML = '';
  const armed = state.alerts.filter((a) => !a.triggeredAt).length;
  $('armedCount').textContent = `${armed} armed`;
  $('clearTriggered').hidden = !state.alerts.some((a) => a.triggeredAt);
  if (state.alerts.length === 0) {
    rows.innerHTML = '<div class="empty-hint">No alerts yet. Create one to get notified on price, % change, or RSI levels.</div>';
  }
  for (const a of state.alerts) {
    const t = state.tickers[a.symbol];
    const row = document.createElement('div');
    row.className = `alert-row${a.triggeredAt ? ' triggered' : ''}`;
    const status = a.triggeredAt
      ? '<span class="alert-status hit">TRIGGERED</span>'
      : t ? `<span class="alert-status armed">now ${formatPrice(t.price)}</span>` : '<span class="alert-status armed">armed</span>';
    row.innerHTML = `
      <div class="alert-main">
        <span class="alert-sym">${a.symbol}</span>
        <span class="alert-cond">${ALERT_LABELS[a.type]} <b>${a.value}</b>${a.type.startsWith('rsi') ? ` (${a.interval || '1h'})` : ''}</span>
        ${a.note ? `<span class="alert-note-text">${a.note}</span>` : ''}
      </div>
      <div class="alert-side">${status}
        ${a.triggeredAt ? '<button class="tiny-btn" data-act="rearm">re-arm</button>' : ''}
        <button class="watch-x" data-act="del" title="Delete">×</button>
      </div>`;
    row.querySelector('[data-act="del"]').addEventListener('click', async () => {
      await fetch(`/api/alerts/${a.id}`, { method: 'DELETE' });
      await refreshAlerts();
    });
    const rearmBtn = row.querySelector('[data-act="rearm"]');
    if (rearmBtn) rearmBtn.addEventListener('click', async () => {
      await fetch(`/api/alerts/${a.id}/rearm`, { method: 'POST' });
      await refreshAlerts();
    });
    rows.appendChild(row);
  }
  renderAlertLines();
}

async function refreshAlerts() {
  state.alerts = await fetch('/api/alerts').then((r) => r.json());
  renderAlerts();
}

async function refreshAnalysis() {
  try {
    state.analysis = await fetch(`/api/analysis?symbol=${state.symbol}&interval=${state.interval}`).then((r) => r.json());
    const a = state.analysis;
    $('statRsi').textContent = a.rsi != null ? a.rsi.toFixed(1) : '—';
    $('statMacd').textContent = a.macd != null ? a.macd.toPrecision(5) : '—';
    $('statEma20').textContent = a.ema20 != null ? formatPrice(a.ema20) : '—';
    $('statEma50').textContent = a.ema50 != null ? formatPrice(a.ema50) : '—';
  } catch {
    /* analysis refresh failed */
  }
}

/* ---------------- alert form + engine events ---------------- */

function beep() {
  if (!state.soundOn) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.65);
  } catch {
    /* audio unavailable */
  }
}

function toast(text) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  $('toasts').appendChild(el);
  setTimeout(() => el.remove(), 10000);
}

function connectAlertEvents() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/ws/ui`);
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.event !== 'alert_triggered') return;
    const a = msg.alert;
    const i = state.alerts.findIndex((x) => x.id === a.id);
    if (i >= 0) state.alerts[i] = a;
    renderAlerts();
    const kind = a.type.startsWith('rsi') ? `RSI ${a.value}` : formatPrice(a.value);
    toast(`🔔 ${a.symbol} — ${ALERT_LABELS[a.type]} ${kind} (now ${formatPrice(a.lastPrice)})`);
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('🔔 TradeScope alert', {
        body: `${a.symbol} — ${ALERT_LABELS[a.type]} ${a.value} (now ${formatPrice(a.lastPrice)})`,
      });
    }
    beep();
  };
  ws.onclose = () => setTimeout(connectAlertEvents, 3000);
}

/* ---------------- chat ---------------- */

function renderChat() {
  const empty = $('chatScroll').querySelector('.chat-empty');
  $('chatScroll').innerHTML = '';
  if (empty && state.chatHistory.length === 0) $('chatScroll').appendChild(empty);
  for (const m of state.chatHistory) {
    const div = document.createElement('div');
    div.className = `chat-msg ${m.role}${m.error ? ' error' : ''}`;
    div.innerHTML = `
      ${m.image ? '<div class="chat-img-tag">📸 chart screenshot attached</div>' : ''}
      <div class="bubble"></div>`;
    div.querySelector('.bubble').textContent = m.text;
    $('chatScroll').appendChild(div);
  }
  $('chatScroll').scrollTop = $('chatScroll').scrollHeight;
  $('chatSend').disabled = state.chatBusy;
  $('analyzeBtn').disabled = state.chatBusy;
}

function buildSnapshot() {
  const t = state.tickers[state.symbol];
  const a = state.analysis || {};
  const fmt = (v) => (v == null ? 'n/a' : Number(v.toPrecision(6)));
  return [
    'Market snapshot (live, Binance):',
    `Symbol: ${state.symbol} | Timeframe: ${state.interval}`,
    `Last price: ${t ? formatPrice(t.price) : 'n/a'} | 24h change: ${t ? t.changePct.toFixed(2) + '%' : 'n/a'}`,
    `24h High/Low: ${t ? formatPrice(t.high) : 'n/a'} / ${t ? formatPrice(t.low) : 'n/a'}`,
    `24h Quote volume: ${t ? Math.round(t.quoteVolume).toLocaleString() : 'n/a'}`,
    `RSI(14): ${fmt(a.rsi)} | MACD(12,26,9): ${fmt(a.macd)} vs signal ${fmt(a.macd_signal)}`,
    `EMA20: ${fmt(a.ema20)} | EMA50: ${fmt(a.ema50)}`,
    `Bollinger(20,2): upper ${fmt(a.bb_upper)}, lower ${fmt(a.bb_lower)}`,
    `Recent 60-bar swing high/low: ${fmt(a.swing_high)} / ${fmt(a.swing_low)}`,
  ].join('\n');
}

async function sendChat(text, imageB64) {
  if (state.chatBusy) return;
  state.chatBusy = true;
  state.chatHistory.push({ role: 'user', text, image: Boolean(imageB64) });
  renderChat();
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (state.geminiKey) headers['x-gemini-key'] = state.geminiKey;
    const messages = [
      ...state.chatHistory.slice(0, -1).map((m) => ({ role: m.role, text: m.text })),
      {
        role: 'user',
        text: `${text}\n\n---\n${buildSnapshot()}`,
        image: imageB64 || undefined,
      },
    ].slice(-8);
    const r = await fetch('/api/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({ messages }),
    });
    const data = await r.json();
    state.chatHistory.push({
      role: 'model',
      text: data.text || data.error || 'No response.',
      error: !data.text,
    });
  } catch (e) {
    state.chatHistory.push({ role: 'model', text: `Request failed: ${e.message}`, error: true });
  } finally {
    state.chatBusy = false;
    renderChat();
    checkHealth();
  }
}

async function analyzeChart() {
  let image;
  try {
    image = chart.takeScreenshot().toDataURL('image/png').split(',')[1];
  } catch {
    image = undefined;
  }
  await sendChat(
    'Please analyze my current chart (screenshot attached) together with the market snapshot below. Cover trend, momentum, key levels, and risks.',
    image
  );
}

async function checkHealth() {
  try {
    const h = await fetch('/api/health').then((r) => r.json());
    state.serverHasKey = Boolean(h.geminiConfigured);
    $('keyHint').textContent = `Key source: ${state.serverHasKey ? 'server (.env) ✅' : state.geminiKey ? 'this browser ✅' : 'not set — paste a free key from aistudio.google.com/apikey'}`;
  } catch {
    /* server unreachable */
  }
}

/* ---------------- wiring ---------------- */

function setSymbol(s) {
  state.symbol = s.toUpperCase();
  save(LS.symbol, state.symbol);
  $('symbolInput').value = '';
  renderTopbar();
  renderWatchlist();
  loadKlines();
}

function setInterval_(i) {
  state.interval = i;
  save(LS.interval, i);
  document.querySelectorAll('.interval-btn').forEach((b) => b.classList.toggle('active', b.dataset.i === i));
  renderTopbar();
  loadKlines();
}

function init() {
  initChart();

  const bar = $('intervalBar');
  for (const i of INTERVALS) {
    const b = document.createElement('button');
    b.className = `interval-btn${i === state.interval ? ' active' : ''}`;
    b.textContent = i;
    b.dataset.i = i;
    b.addEventListener('click', () => setInterval_(i));
    bar.appendChild(b);
  }

  $('symbolForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const s = $('symbolInput').value.trim().toUpperCase();
    if (s) setSymbol(s);
  });
  $('emaToggle').addEventListener('click', () => {
    state.showEma = !state.showEma;
    $('emaToggle').classList.toggle('on', state.showEma);
    renderOverlays();
  });
  $('bbToggle').addEventListener('click', () => {
    state.showBb = !state.showBb;
    $('bbToggle').classList.toggle('on', state.showBb);
    renderOverlays();
  });

  $('watchAdd').addEventListener('click', () => {
    const s = prompt('Add symbol to watchlist (e.g. SOLUSDT)');
    if (s && !state.watchlist.includes(s.trim().toUpperCase())) {
      state.watchlist.push(s.trim().toUpperCase());
      save(LS.watchlist, state.watchlist);
      renderWatchlist();
    }
  });

  const typeSelect = $('alertType');
  for (const [k, v] of Object.entries(ALERT_LABELS)) {
    const o = document.createElement('option');
    o.value = k;
    o.textContent = v;
    typeSelect.appendChild(o);
  }
  typeSelect.addEventListener('change', () => {
    const rsi = typeSelect.value.startsWith('rsi');
    $('alertValue').placeholder = rsi ? '0–100' : 'Price';
  });
  $('alertToggle').addEventListener('click', () => {
    $('alertForm').hidden = !$('alertForm').hidden;
    $('alertSymbol').value = state.symbol;
  });
  $('useCurrent').addEventListener('click', () => {
    const t = state.tickers[state.symbol];
    if (t) $('alertValue').value = t.price;
  });
  $('alertSubmit').addEventListener('click', async () => {
    const value = Number($('alertValue').value);
    if (!Number.isFinite(value) || $('alertValue').value === '') return;
    await fetch('/api/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symbol: $('alertSymbol').value.trim().toUpperCase(),
        type: typeSelect.value,
        value,
        note: $('alertNote').value || null,
        interval: '1h',
      }),
    });
    $('alertValue').value = '';
    $('alertNote').value = '';
    $('alertForm').hidden = true;
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    await refreshAlerts();
  });
  $('clearTriggered').addEventListener('click', async () => {
    await fetch('/api/alerts', { method: 'DELETE' });
    await refreshAlerts();
  });

  $('notifBtn').addEventListener('click', async () => {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      const off = $('notifBtn').classList.toggle('on');
      return;
    }
    const res = await Notification.requestPermission();
    $('notifBtn').classList.toggle('on', res === 'granted');
  });
  $('soundBtn').addEventListener('click', () => {
    state.soundOn = !state.soundOn;
    save(LS.sound, state.soundOn);
    $('soundBtn').classList.toggle('on', state.soundOn);
    $('soundBtn').textContent = state.soundOn ? '🔊' : '🔇';
  });

  $('chatSend').addEventListener('click', () => {
    const t = $('chatInput').value.trim();
    if (!t) return;
    $('chatInput').value = '';
    sendChat(t);
  });
  $('chatInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('chatSend').click();
  });
  $('analyzeBtn').addEventListener('click', analyzeChart);
  $('suggestAnalyze').addEventListener('click', analyzeChart);
  document.querySelectorAll('.chat-suggestions [data-q]').forEach((b) =>
    b.addEventListener('click', () => sendChat(b.dataset.q))
  );
  $('chatSettingsBtn').addEventListener('click', () => {
    $('chatSettings').hidden = !$('chatSettings').hidden;
  });
  $('keySave').addEventListener('click', () => {
    const k = $('keyInput').value.trim();
    if (k) {
      state.geminiKey = k;
      save(LS.geminiKey, k);
      $('keyInput').value = '';
      $('chatSettings').hidden = true;
      checkHealth();
    }
  });

  renderTopbar();
  renderWatchlist();
  loadKlines();
  refreshAlerts();
  checkHealth();
  connectKline();
  connectMiniTickers();
  connectAlertEvents();
  setInterval(refreshAnalysis, 20000);
  setInterval(async () => {
    try {
      const syms = [...new Set([...state.watchlist, state.symbol])];
      const rows = await fetch(`/api/tickers?symbols=${syms.join(',')}`).then((r) => r.json());
      for (const t of rows) state.tickers[t.symbol] = t;
      renderWatchlist();
    } catch {
      /* ticker poll failed */
    }
  }, 20000);
}

init();
