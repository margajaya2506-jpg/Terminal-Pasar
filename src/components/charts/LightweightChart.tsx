"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import type { OhlcBar } from "@/data/types";
import { useTerminalStore, type ThemeMode } from "@/store/useTerminalStore";

export type ChartSeriesType = "candles" | "area";

export interface LightweightChartProps {
  bars: OhlcBar[];
  type?: ChartSeriesType;
  /**
   * Tinggi dalam px, atau `"auto"` untuk mengikuti tinggi container (mis. `flex-1`).
   * Lebar selalu mengikuti container (ResizeObserver).
   */
  height?: number | "auto";
  showVolume?: boolean;
  /** Presisi harga di sumbu kanan. */
  decimals?: number;
  /** Bar di bawah crosshair; `null` saat mouse keluar dari chart. */
  onCrosshairBar?: (bar: OhlcBar | null) => void;
  className?: string;
}

/** Palet mengikuti token CSS di globals.css. */
export const CHART_THEMES: Record<ThemeMode, Record<"bg" | "text" | "grid" | "border" | "up" | "down" | "accent" | "crosshair", string>> = {
  dark: {
    bg: "#11161f",
    text: "#8b96a8",
    grid: "#18202b",
    border: "#1e2633",
    up: "#22c55e",
    down: "#f43f5e",
    accent: "#4c8dff",
    crosshair: "#5d6879",
  },
  light: {
    bg: "#ffffff",
    text: "#5b6676",
    grid: "#eef2f7",
    border: "#dde3ec",
    up: "#059669",
    down: "#dc2626",
    accent: "#2563eb",
    crosshair: "#8a94a3",
  },
};

const alpha = (hex: string, a: number) =>
  `${hex}${Math.round(a * 255)
    .toString(16)
    .padStart(2, "0")}`;

/** Urutkan & buang waktu ganda (Lightweight Charts mewajibkan waktu naik ketat). */
export function prepareBars(bars: readonly OhlcBar[]): OhlcBar[] {
  const sorted = [...bars].sort((a, b) => a.time - b.time);
  return sorted.filter((b, i) => i === 0 || b.time !== sorted[i - 1].time);
}

/**
 * Wrapper reusable TradingView Lightweight Charts v5 (client-only).
 * - Responsif via ResizeObserver
 * - Warna mengikuti Dark/Light Mode dari useTerminalStore
 * - `chart.remove()` saat unmount
 */
export function LightweightChart({
  bars,
  type = "candles",
  height = 320,
  showVolume = true,
  decimals = 2,
  onCrosshairBar,
  className,
}: LightweightChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const priceRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const volumeRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const crosshairCb = useRef(onCrosshairBar);
  crosshairCb.current = onCrosshairBar;

  const theme = useTerminalStore((s) => s.theme);
  const palette = CHART_THEMES[theme];
  const data = useMemo(() => prepareBars(bars), [bars]);
  const byTime = useMemo(() => new Map(data.map((b) => [b.time, b])), [data]);
  const byTimeRef = useRef(byTime);
  byTimeRef.current = byTime;

  const heightRef = useRef(height);
  heightRef.current = height;

  // 1) Buat chart sekali + ResizeObserver + cleanup.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = createChart(el, {
      width: el.clientWidth,
      height: height === "auto" ? Math.max(el.clientHeight, 120) : height,
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { scaleMargins: { top: 0.08, bottom: 0.22 } },
      timeScale: { timeVisible: true, secondsVisible: false, rightOffset: 4 },
      handleScroll: true,
      handleScale: true,
    });
    chartRef.current = chart;

    const onMove = (param: MouseEventParams<Time>) => {
      if (param.time === undefined || !param.point || param.point.x < 0 || param.point.y < 0) {
        crosshairCb.current?.(null);
        return;
      }
      crosshairCb.current?.(byTimeRef.current.get(param.time as number) ?? null);
    };
    chart.subscribeCrosshairMove(onMove);

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      const w = Math.floor(rect?.width ?? el.clientWidth);
      const h = Math.floor(rect?.height ?? el.clientHeight);
      if (heightRef.current === "auto") {
        if (w > 0 && h > 0) chart.applyOptions({ width: w, height: h });
      } else if (w > 0) {
        chart.applyOptions({ width: w });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.unsubscribeCrosshairMove(onMove);
      chart.remove();
      chartRef.current = null;
      priceRef.current = null;
      volumeRef.current = null;
    };
    // height ditangani efek terpisah
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!chartRef.current || !el) return;
    chartRef.current.applyOptions({ height: height === "auto" ? Math.max(el.clientHeight, 120) : height });
  }, [height]);

  // 2) Series harga (ganti saat tipe berubah) + volume.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    if (priceRef.current) chart.removeSeries(priceRef.current);
    const priceFormat = { type: "price" as const, precision: decimals, minMove: 1 / 10 ** decimals };
    priceRef.current =
      type === "candles"
        ? chart.addSeries(CandlestickSeries, { priceFormat })
        : chart.addSeries(AreaSeries, { priceFormat, lineWidth: 2 });

    if (showVolume && !volumeRef.current) {
      volumeRef.current = chart.addSeries(HistogramSeries, {
        priceScaleId: "vol",
        priceFormat: { type: "volume" },
        lastValueVisible: false,
        priceLineVisible: false,
      });
      chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    } else if (!showVolume && volumeRef.current) {
      chart.removeSeries(volumeRef.current);
      volumeRef.current = null;
    }
  }, [type, showVolume, decimals]);

  // 3) Warna mengikuti tema.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: palette.bg },
        textColor: palette.text,
        fontFamily: "JetBrains Mono, SF Mono, ui-monospace, Menlo, Consolas, monospace",
        fontSize: 11,
        attributionLogo: true,
      },
      grid: { vertLines: { color: palette.grid }, horzLines: { color: palette.grid } },
      rightPriceScale: { borderColor: palette.border },
      timeScale: { borderColor: palette.border },
      crosshair: {
        vertLine: { color: palette.crosshair, labelBackgroundColor: palette.crosshair },
        horzLine: { color: palette.crosshair, labelBackgroundColor: palette.crosshair },
      },
    });
    if (type === "candles") {
      priceRef.current?.applyOptions({
        upColor: palette.up,
        downColor: palette.down,
        borderUpColor: palette.up,
        borderDownColor: palette.down,
        wickUpColor: palette.up,
        wickDownColor: palette.down,
      });
    } else {
      priceRef.current?.applyOptions({
        lineColor: palette.accent,
        topColor: alpha(palette.accent, 0.35),
        bottomColor: alpha(palette.accent, 0.02),
      });
    }
  }, [palette, type, showVolume, decimals]);

  // 4) Data — hanya saat data/tipe berubah; di sinilah satu-satunya fitContent().
  useEffect(() => {
    const price = priceRef.current;
    if (!price) return;
    const t = (b: OhlcBar) => b.time as UTCTimestamp;
    if (type === "candles") {
      price.setData(data.map((b) => ({ time: t(b), open: b.open, high: b.high, low: b.low, close: b.close })));
    } else {
      price.setData(data.map((b) => ({ time: t(b), value: b.close })));
    }
    chartRef.current?.timeScale().fitContent();
  }, [data, type, showVolume, decimals]);

  // 5) Warna volume ikut tema/data, tanpa menyentuh zoom/scroll.
  useEffect(() => {
    volumeRef.current?.setData(
      data.map((b) => ({
        time: b.time as UTCTimestamp,
        value: b.volume,
        color: alpha(b.close >= b.open ? palette.up : palette.down, 0.35),
      })),
    );
  }, [data, palette, showVolume, type, decimals]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={height === "auto" ? { height: "100%", minHeight: 120 } : { height }}
      data-testid="lw-chart"
    />
  );
}
