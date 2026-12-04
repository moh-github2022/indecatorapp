"""Technical indicators — pure Python port of the TypeScript implementations."""


def sma(values: list[float], period: int) -> list[float | None]:
    out: list[float | None] = [None] * len(values)
    window: list[float] = []
    total = 0.0
    for i, v in enumerate(values):
        window.append(v)
        total += v
        if len(window) > period:
            total -= window.pop(0)
        if len(window) == period:
            out[i] = total / period
    return out


def ema(values: list[float], period: int) -> list[float | None]:
    out: list[float | None] = [None] * len(values)
    if len(values) < period:
        return out
    k = 2 / (period + 1)
    prev = sum(values[:period]) / period
    out[period - 1] = prev
    for i in range(period, len(values)):
        prev = values[i] * k + prev * (1 - k)
        out[i] = prev
    return out


def rsi(closes: list[float], period: int = 14) -> list[float | None]:
    out: list[float | None] = [None] * len(closes)
    if len(closes) <= period:
        return out
    gain = loss = 0.0
    for i in range(1, period + 1):
        d = closes[i] - closes[i - 1]
        if d >= 0:
            gain += d
        else:
            loss -= d
    avg_g, avg_l = gain / period, loss / period
    out[period] = 100.0 if avg_l == 0 else 100 - 100 / (1 + avg_g / avg_l)
    for i in range(period + 1, len(closes)):
        d = closes[i] - closes[i - 1]
        avg_g = (avg_g * (period - 1) + max(d, 0.0)) / period
        avg_l = (avg_l * (period - 1) + max(-d, 0.0)) / period
        out[i] = 100.0 if avg_l == 0 else 100 - 100 / (1 + avg_g / avg_l)
    return out


def macd(
    closes: list[float], fast: int = 12, slow: int = 26, signal_p: int = 9
) -> dict[str, list[float | None]]:
    ema_fast, ema_slow = ema(closes, fast), ema(closes, slow)
    macd_line: list[float | None] = [
        (f - s) if f is not None and s is not None else None for f, s in zip(ema_fast, ema_slow)
    ]
    defined = [v for v in macd_line if v is not None]
    sig_defined = ema(defined, signal_p)
    offset = len(macd_line) - len(defined)
    signal: list[float | None] = [None] * len(macd_line)
    for i, v in enumerate(sig_defined):
        if v is not None:
            signal[i + offset] = v
    hist = [
        (m - s) if m is not None and s is not None else None
        for m, s in zip(macd_line, signal)
    ]
    return {"macd": macd_line, "signal": signal, "hist": hist}


def bollinger(
    closes: list[float], period: int = 20, mult: float = 2
) -> dict[str, list[float | None]]:
    mid = sma(closes, period)
    upper: list[float | None] = [None] * len(closes)
    lower: list[float | None] = [None] * len(closes)
    for i in range(period - 1, len(closes)):
        m = mid[i]
        if m is None:
            continue
        window = closes[i - period + 1 : i + 1]
        sd = (sum((v - m) ** 2 for v in window) / period) ** 0.5
        upper[i] = m + mult * sd
        lower[i] = m - mult * sd
    return {"upper": upper, "mid": mid, "lower": lower}


def last(seq: list[float | None]) -> float | None:
    for v in reversed(seq):
        if v is not None:
            return v
    return None
