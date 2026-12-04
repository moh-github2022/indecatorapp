import { useEffect, useRef } from 'react';
import {
  ColorType,
  CrosshairMode,
  createChart,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Alert, Candle } from '../types';
import { bollinger, ema } from '../lib/indicators';
import type { LineData } from 'lightweight-charts';

const UP = '#26a69a';
const DOWN = '#ef5350';

interface Props {
  candles: Candle[];
  loading: boolean;
  error: string | null;
  alerts: Alert[];
  symbol: string;
  showEma: boolean;
  showBollinger: boolean;
  onChartReady: (chart: IChartApi) => void;
}

export default function Chart({
  candles,
  loading,
  error,
  alerts,
  symbol,
  showEma,
  showBollinger,
  onChartReady,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<{
    candles?: ISeriesApi<'Candlestick'>;
    volume?: ISeriesApi<'Histogram'>;
    ema20?: ISeriesApi<'Line'>;
    ema50?: ISeriesApi<'Line'>;
    bbUpper?: ISeriesApi<'Line'>;
    bbLower?: ISeriesApi<'Line'>;
  }>({});

  // create chart once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#131722' },
        textColor: '#b2b5be',
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif",
      },
      grid: {
        vertLines: { color: '#1e222d' },
        horzLines: { color: '#1e222d' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { labelBackgroundColor: '#363a45' },
        horzLine: { labelBackgroundColor: '#363a45' },
      },
      rightPriceScale: { borderColor: '#2a2e39' },
      timeScale: { borderColor: '#2a2e39', timeVisible: true, secondsVisible: false },
      autoSize: true,
    });
    chartRef.current = chart;
    onChartReady(chart);

    return () => {
      chart.remove();
      chartRef.current = null;
      seriesRef.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // candle + volume data
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    if (!seriesRef.current.candles) {
      seriesRef.current.candles = chart.addCandlestickSeries({
        upColor: UP,
        downColor: DOWN,
        borderUpColor: UP,
        borderDownColor: DOWN,
        wickUpColor: UP,
        wickDownColor: DOWN,
      });
    }
    if (!seriesRef.current.volume) {
      const v = chart.addHistogramSeries({
        priceFormat: { type: 'volume' },
        priceScaleId: 'vol',
      });
      chart.priceScale('vol').applyOptions({
        scaleMargins: { top: 0.85, bottom: 0 },
      });
      seriesRef.current.volume = v;
    }
    seriesRef.current.candles.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );
    seriesRef.current.volume.setData(
      candles.map((c) => ({
        time: c.time as UTCTimestamp,
        value: c.volume,
        color: c.close >= c.open ? 'rgba(38,166,154,0.45)' : 'rgba(239,83,80,0.45)',
      }))
    );
  }, [candles]);

  // EMA overlays
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const detach = (key: 'ema20' | 'ema50' | 'bbUpper' | 'bbLower') => {
      const s = seriesRef.current[key];
      if (s) {
        chart.removeSeries(s);
        seriesRef.current[key] = undefined;
      }
    };

    if (!showEma || candles.length === 0) {
      detach('ema20');
      detach('ema50');
    }
    if (!showBollinger || candles.length === 0) {
      detach('bbUpper');
      detach('bbLower');
    }
    if (candles.length === 0) return;

    const closes = candles.map((c) => c.close);
    const toLine = (vals: (number | null)[]) =>
      candles
        .map((c, i) => ({
          time: c.time as UTCTimestamp,
          value: vals[i],
        }))
        .filter((p): p is { time: UTCTimestamp; value: number } => p.value != null);

    if (showEma) {
      if (!seriesRef.current.ema20) {
        seriesRef.current.ema20 = chart.addLineSeries({
          color: '#42a5f5',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
        });
      }
      if (!seriesRef.current.ema50) {
        seriesRef.current.ema50 = chart.addLineSeries({
          color: '#ffb74d',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
        });
      }
      seriesRef.current.ema20.setData(lineData(candles, ema(closes, 20)));
      seriesRef.current.ema50.setData(lineData(candles, ema(closes, 50)));
    }
    if (showBollinger) {
      if (!seriesRef.current.bbUpper) {
        seriesRef.current.bbUpper = chart.addLineSeries({
          color: 'rgba(174,130,255,0.7)',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
        });
      }
      if (!seriesRef.current.bbLower) {
        seriesRef.current.bbLower = chart.addLineSeries({
          color: 'rgba(174,130,255,0.7)',
          lineWidth: 1,
          priceLineVisible: false,
          lastValueVisible: false,
        });
      }
      const { upper, lower } = bollinger(closes);
      seriesRef.current.bbUpper.setData(lineData(candles, upper));
      seriesRef.current.bbLower.setData(lineData(candles, lower));
    }
  }, [candles, showEma, showBollinger]);

  // alert price lines
  useEffect(() => {
    const series = seriesRef.current.candles;
    if (!series) return;
    const lines: ReturnType<typeof series.createPriceLine>[] = [];
    for (const a of alerts) {
      if (!a.symbol || a.symbol !== symbol || a.triggeredAt) continue;
      if (a.type === 'price_above' || a.type === 'price_below') {
        lines.push(
          series.createPriceLine({
            price: a.value,
            color: a.type === 'price_above' ? UP : DOWN,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: `🔔 ${a.type === 'price_above' ? '≥' : '≤'} ${a.value}`,
          })
        );
      }
    }
    return () => {
      for (const l of lines) series.removePriceLine(l);
    };
  }, [alerts, symbol, candles]);

  return (
    <div className="chart-wrap">
      <div ref={containerRef} className="chart" />
      {loading && <div className="chart-overlay">Loading {symbol}…</div>}
      {error && <div className="chart-overlay error">{error}</div>}
    </div>
  );
}

function lineData(candles: Candle[], vals: (number | null)[]): LineData<UTCTimestamp>[] {
  const out: LineData<UTCTimestamp>[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (vals[i] != null) out.push({ time: candles[i].time as UTCTimestamp, value: vals[i] as number });
  }
  return out;
}
