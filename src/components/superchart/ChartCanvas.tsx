"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  createChart,
  createSeriesMarkers,
  type ISeriesMarkersPluginApi,
  type SeriesMarker,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type LogicalRange,
  type MouseEventParams,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { CHART_THEMES, prepareBars } from "@/components/charts/LightweightChart";
import type { OhlcBar } from "@/data/types";
import type { ConePoint } from "@/lib/quant/cone";
import { LEFT_EDGE_THRESHOLD } from "@/lib/superchart/history";
import { computeIndicator, type IndicatorOutput } from "@/lib/ta/catalog";
import { useTerminalStore } from "@/store/useTerminalStore";
import type { ChartStyle } from "./ChartToolbar";
import { activeSubPaneCount, orderOutputsByPane, paneStretchFactors } from "./paneLayout";

export interface ChartEngine {
  chart: IChartApi;
  price: ISeriesApi<SeriesType>;
}

export interface CompareSeriesInput {
  key: string;
  label: string;
  color: string;
  hidden: boolean;
  bars: OhlcBar[];
}

export interface TradeMarker {
  time: number;
  side: "BUY" | "SELL";
  text: string;
}

export interface AutoSetupLevels {
  entry: number;
  stopLoss: number;
  target1: number;
  /** Opsional: Target 2 (Auto Setup adaptif). */
  target2?: number | null;
}

interface ChartCanvasProps {
  /** Identitas deret data (simbol/interval/range). */
  dataKey: string;
  /**
   * Berubah → chart di-fit ulang (default = `dataKey`). Dibuat tetap saat histori lama dimuat otomatis
   * atau candle live masuk, supaya posisi scroll/zoom pengguna tidak ter-reset.
   */
  viewKey?: string;
  /** Dipanggil saat pengguna menggeser chart mentok ke kiri (`visibleLogicalRange.from < 5`). */
  onReachLeftEdge?: () => void;
  bars: OhlcBar[];
  decimals: number;
  chartStyle: ChartStyle;
  intraday: boolean;
  indicators: string[];
  hiddenIndicators: string[];
  compare: CompareSeriesInput[];
  logScale: boolean;
  autoScale: boolean;
  /** Bertambah setiap tombol Reset ditekan. */
  resetToken: number;
  autoSetup: AutoSetupLevels | null;
  /** `true` saat kotak SetupOverlay tampil: garis horizontal penuh disembunyikan, label harga di sumbu tetap. */
  setupBoxes?: boolean;
  /** Titik proyeksi Probability Cone (20 bar setelah bar terakhir), null = mati. */
  cone: ConePoint[] | null;
  /** Marker BUY/SELL hasil backtest (null = tidak tampil). */
  markers?: TradeMarker[] | null;
  onHoverIndex: (index: number | null) => void;
  /** Overlay (legend, drawing) yang dirender di atas kanvas; menerima engine saat siap. */
  children?: (engine: ChartEngine | null, bars: OhlcBar[]) => ReactNode;
}

const alpha = (hex: string, a: number) => `${hex}${Math.round(a * 255).toString(16).padStart(2, "0")}`;
const SUB_PANE_HEIGHT = 120;

/** Lima garis cone: persentil, label, dan gaya garis. */
export const CONE_LINES = [
  { key: "p95", label: "P95", width: 1, dash: LineStyle.Dotted, tone: "up" },
  { key: "p84", label: "P84", width: 1, dash: LineStyle.Dashed, tone: "up" },
  { key: "p50", label: "P50", width: 2, dash: LineStyle.Solid, tone: "accent" },
  { key: "p16", label: "P16", width: 1, dash: LineStyle.Dashed, tone: "down" },
  { key: "p05", label: "P05", width: 1, dash: LineStyle.Dotted, tone: "down" },
] as const;

/**
 * Workspace chart Superchart (TradingView Lightweight Charts v5):
 * harga + volume, overlay & sub-pane indikator, pembanding (% scale), skala Log/Auto, Auto Setup.
 */
export function ChartCanvas(props: ChartCanvasProps) {
  const { bars: rawBars, chartStyle, decimals } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const priceRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const volumeRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const compareRef = useRef(new Map<string, ISeriesApi<"Line">>());
  const indicatorRef = useRef<{ series: ISeriesApi<SeriesType>[]; byId: Map<string, ISeriesApi<SeriesType>[]> }>({ series: [], byId: new Map() });
  const setupLinesRef = useRef<IPriceLine[]>([]);
  const coneRef = useRef<ISeriesApi<"Line">[]>([]);
  const markersRef = useRef<{ series: ISeriesApi<SeriesType>; api: ISeriesMarkersPluginApi<Time> } | null>(null);
  /** dataKey terakhir yang sudah digulir agar proyeksi cone terlihat (null = cone mati). */
  const coneShownKey = useRef<string | null>(null);
  const fittedKey = useRef<string | null>(null);
  const hoverCb = useRef(props.onHoverIndex);
  hoverCb.current = props.onHoverIndex;
  const edgeCb = useRef(props.onReachLeftEdge);
  edgeCb.current = props.onReachLeftEdge;
  /** Abaikan perubahan range akibat fit/scroll/setData terprogram (bukan geseran pengguna). */
  const suppressEdgeUntil = useRef(0);
  const quiet = () => {
    suppressEdgeUntil.current = Date.now() + 600;
  };
  /** Deret terakhir yang sudah dikirim ke series (untuk update candle terakhir tanpa setData penuh). */
  const appliedRef = useRef<{ bars: OhlcBar[]; style: ChartStyle; series: ISeriesApi<SeriesType>; palette: unknown } | null>(null);
  const viewKey = props.viewKey ?? props.dataKey;

  const [engine, setEngine] = useState<ChartEngine | null>(null);
  const theme = useTerminalStore((s) => s.theme);
  const palette = CHART_THEMES[theme];
  const bars = useMemo(() => prepareBars(rawBars), [rawBars]);

  // 1) Chart + ResizeObserver (lebar & tinggi ikut container) + cleanup.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = createChart(el, {
      width: el.clientWidth || 600,
      height: el.clientHeight || 400,
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { scaleMargins: { top: 0.08, bottom: 0.2 } },
      timeScale: { timeVisible: true, secondsVisible: false, rightOffset: 6 },
    });
    chartRef.current = chart;
    const onMove = (p: MouseEventParams<Time>) => {
      const inside = p.point && p.point.x >= 0 && p.point.y >= 0 && p.logical !== undefined;
      hoverCb.current(inside ? Math.round(p.logical as number) : null);
    };
    chart.subscribeCrosshairMove(onMove);
    const onRange = (r: LogicalRange | null) => {
      if (!r || Date.now() < suppressEdgeUntil.current) return;
      if (r.from < LEFT_EDGE_THRESHOLD) edgeCb.current?.();
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRange);
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 0 && r.height > 0) chart.applyOptions({ width: Math.floor(r.width), height: Math.floor(r.height) });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.unsubscribeCrosshairMove(onMove);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange);
      chart.remove();
      chartRef.current = null;
      priceRef.current = null;
      volumeRef.current = null;
      compareRef.current.clear();
      indicatorRef.current = { series: [], byId: new Map() };
      setupLinesRef.current = [];
      coneRef.current = [];
      markersRef.current = null;
      appliedRef.current = null;
      setEngine(null);
    };
  }, []);

  // 2) Series harga (ganti saat tipe chart berubah) + volume.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    if (priceRef.current) {
      chart.removeSeries(priceRef.current);
      setupLinesRef.current = [];
    }
    const priceFormat = { type: "price" as const, precision: decimals, minMove: 1 / 10 ** decimals };
    const price =
      chartStyle === "candles"
        ? chart.addSeries(CandlestickSeries, { priceFormat }, 0)
        : chart.addSeries(AreaSeries, { priceFormat, lineWidth: 2 }, 0);
    priceRef.current = price;
    if (!volumeRef.current) {
      volumeRef.current = chart.addSeries(
        HistogramSeries,
        { priceScaleId: "vol", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false },
        0,
      );
      chart.priceScale("vol", 0).applyOptions({ scaleMargins: { top: 0.84, bottom: 0 } });
    }
    fittedKey.current = null;
    appliedRef.current = null;
    setEngine({ chart, price });
  }, [chartStyle, decimals]);

  // 3) Tema (tanpa mengubah zoom/scroll).
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: palette.bg },
        textColor: palette.text,
        fontFamily: "JetBrains Mono, SF Mono, ui-monospace, Menlo, Consolas, monospace",
        fontSize: 11,
        panes: { separatorColor: palette.border, separatorHoverColor: palette.grid },
      },
      grid: { vertLines: { color: palette.grid }, horzLines: { color: palette.grid } },
      rightPriceScale: { borderColor: palette.border },
      timeScale: { borderColor: palette.border },
      crosshair: {
        vertLine: { color: palette.crosshair, labelBackgroundColor: palette.crosshair },
        horzLine: { color: palette.crosshair, labelBackgroundColor: palette.crosshair },
      },
    });
    if (chartStyle === "candles") {
      priceRef.current?.applyOptions({
        upColor: palette.up,
        downColor: palette.down,
        borderUpColor: palette.up,
        borderDownColor: palette.down,
        wickUpColor: palette.up,
        wickDownColor: palette.down,
      });
    } else {
      priceRef.current?.applyOptions({ lineColor: palette.accent, topColor: alpha(palette.accent, 0.3), bottomColor: alpha(palette.accent, 0.02) });
    }
  }, [palette, chartStyle, engine]);

  // 4) Data harga + volume. fitContent hanya saat `viewKey` berubah (simbol/interval/range pilihan pengguna/tipe).
  //    Candle live / langkah replay (bar terakhir berubah atau bertambah satu) → series.update() saja, tanpa reset zoom.
  //    Histori lama yang ditempel di depan → setData; Lightweight Charts menjaga posisi relatif terhadap bar terakhir.
  useEffect(() => {
    const price = priceRef.current;
    if (!price) return;
    const t = (b: OhlcBar) => b.time as UTCTimestamp;
    const point = (b: OhlcBar) =>
      chartStyle === "candles" ? { time: t(b), open: b.open, high: b.high, low: b.low, close: b.close } : { time: t(b), value: b.close };
    const vol = (b: OhlcBar) => ({ time: t(b), value: b.volume, color: alpha(b.close >= b.open ? palette.up : palette.down, 0.3) });
    const prev = appliedRef.current;
    const n = bars.length;
    const incremental =
      prev !== null &&
      prev.series === price &&
      prev.style === chartStyle &&
      prev.palette === palette &&
      fittedKey.current === viewKey &&
      n > 1 &&
      prev.bars.length > 1 &&
      prev.bars[0].time === bars[0].time &&
      ((n === prev.bars.length && prev.bars[n - 1].time === bars[n - 1].time && prev.bars[n - 2].time === bars[n - 2].time) ||
        (n === prev.bars.length + 1 && prev.bars[n - 2].time === bars[n - 2].time));
    if (incremental) {
      const last = bars[n - 1];
      price.update(point(last));
      volumeRef.current?.update(vol(last));
    } else {
      quiet();
      price.setData(bars.map(point));
      volumeRef.current?.setData(bars.map(vol));
    }
    appliedRef.current = { bars, style: chartStyle, series: price, palette };
    if (n > 0 && fittedKey.current !== viewKey) {
      quiet();
      chartRef.current?.timeScale().fitContent();
      fittedKey.current = viewKey;
    }
  }, [bars, chartStyle, palette, viewKey, engine]);

  // 5) Pembanding (LineSeries per simbol).
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const map = compareRef.current;
    const wanted = new Set(props.compare.map((c) => c.key));
    for (const [key, s] of map) {
      if (!wanted.has(key)) {
        chart.removeSeries(s);
        map.delete(key);
      }
    }
    for (const c of props.compare) {
      let s = map.get(c.key);
      if (!s) {
        s = chart.addSeries(LineSeries, { lineWidth: 2, priceLineVisible: false, lastValueVisible: true, title: c.label }, 0);
        map.set(c.key, s);
      }
      s.applyOptions({ color: c.color, visible: !c.hidden, title: c.label });
      s.setData(prepareBars(c.bars).map((b) => ({ time: b.time as UTCTimestamp, value: b.close })));
    }
  }, [props.compare, engine]);

  // 6) Mode skala: Percentage saat ada pembanding terlihat, selain itu Log/Normal; Auto scale.
  const hasCompare = props.compare.some((c) => !c.hidden);
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const mode = hasCompare ? PriceScaleMode.Percentage : props.logScale ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal;
    chart.priceScale("right", 0).applyOptions({ mode, autoScale: props.autoScale });
  }, [hasCompare, props.logScale, props.autoScale, engine]);

  // 7) Reset → fitContent.
  useEffect(() => {
    if (props.resetToken > 0) {
      quiet();
      chartRef.current?.timeScale().fitContent();
    }
  }, [props.resetToken]);

  // 8) Indikator: overlay di pane 0, RSI/MACD/DSS di sub-pane (urutan tetap, lihat paneLayout.ts).
  const outputs = useMemo(
    () =>
      props.indicators
        .map((id) => computeIndicator(id, bars, { intraday: props.intraday }))
        .filter((o): o is IndicatorOutput => o !== null),
    [props.indicators, bars, props.intraday],
  );
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    for (const s of indicatorRef.current.series) chart.removeSeries(s);
    indicatorRef.current = { series: [], byId: new Map() };
    // Tambahkan menurut indeks pane (0 → 1 → 2 → 3), bukan urutan klik, agar LWC v5 tidak membuat pane di posisi salah.
    for (const { output: out, paneIndex } of orderOutputsByPane(outputs)) {
      const created: ISeriesApi<SeriesType>[] = [];
      for (const line of out.lines) {
        const common = { priceLineVisible: false, lastValueVisible: out.pane !== "overlay", title: out.pane === "overlay" ? "" : line.label };
        const s =
          line.style === "histogram"
            ? chart.addSeries(HistogramSeries, { ...common, color: line.color }, paneIndex)
            : chart.addSeries(
                LineSeries,
                { ...common, color: line.color, lineWidth: 1, lineStyle: line.dashed ? LineStyle.Dashed : LineStyle.Solid, crosshairMarkerVisible: false },
                paneIndex,
              );
        s.setData(
          line.points.map((p, i) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
            ...(line.colors ? { color: line.colors[i] } : {}),
          })),
        );
        created.push(s);
      }
      if (out.levels && created[created.length - 1]) {
        const host = created.find((s) => s.seriesType() === "Line") ?? created[0];
        for (const level of out.levels) {
          host.createPriceLine({ price: level, color: palette.crosshair, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: "" });
        }
      }
      indicatorRef.current.series.push(...created);
      indicatorRef.current.byId.set(out.id, created);
    }
    // Proporsi pane lewat stretch factor (setHeight berurutan di LWC v5 menggeser rasio secara kumulatif,
    // sehingga sub-pane awal terjepit). Sub-pane aktif selalu sama tinggi.
    const panes = chart.panes();
    const factors = paneStretchFactors(Math.min(activeSubPaneCount(outputs), panes.length - 1));
    factors.forEach((factor, i) => {
      const pane = panes[i] as (typeof panes)[number] & { setStretchFactor?: (f: number) => void };
      if (typeof pane.setStretchFactor === "function") pane.setStretchFactor(factor);
      else if (i > 0) pane.setHeight(SUB_PANE_HEIGHT); // cadangan untuk versi/mock tanpa setStretchFactor
    });
  }, [outputs, palette, engine]);

  useEffect(() => {
    for (const [id, series] of indicatorRef.current.byId) {
      const visible = !props.hiddenIndicators.includes(id);
      for (const s of series) s.applyOptions({ visible });
    }
  }, [props.hiddenIndicators, outputs, engine]);

  // 9) Auto Setup: price line Entry (biru solid) / Stop loss (merah dashed) / Target 1 (hijau dashed) / Target 2 (hijau dotted).
  useEffect(() => {
    const price = priceRef.current;
    if (!price) return;
    for (const l of setupLinesRef.current) price.removePriceLine(l);
    setupLinesRef.current = [];
    if (!props.autoSetup) return;
    const lv = props.autoSetup;
    const lineVisible = !props.setupBoxes;
    setupLinesRef.current = [
      price.createPriceLine({ price: lv.entry, color: palette.accent, lineWidth: 2, lineStyle: LineStyle.Solid, lineVisible, axisLabelVisible: true, title: "Entry" }),
      price.createPriceLine({ price: lv.stopLoss, color: palette.down, lineWidth: 2, lineStyle: LineStyle.Dashed, lineVisible, axisLabelVisible: true, title: "Stop loss" }),
      price.createPriceLine({ price: lv.target1, color: palette.up, lineWidth: 2, lineStyle: LineStyle.Dashed, lineVisible, axisLabelVisible: true, title: "Target 1" }),
      ...(lv.target2 != null
        ? [price.createPriceLine({ price: lv.target2, color: palette.up, lineWidth: 2, lineStyle: LineStyle.Dotted, lineVisible, axisLabelVisible: true, title: "Target 2" })]
        : []),
    ];
  }, [props.autoSetup, props.setupBoxes, palette, engine]);

  // 10) Probability Cone: 5 LineSeries di pane 0, mulai dari close bar terakhir.
  const lastBar = bars.length > 0 ? bars[bars.length - 1] : null;
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    for (const s of coneRef.current) chart.removeSeries(s);
    coneRef.current = [];
    const points = props.cone && lastBar ? props.cone.filter((p) => p.time > lastBar.time) : [];
    if (!lastBar || points.length === 0) {
      coneShownKey.current = null;
      return;
    }
    const color = { up: palette.up, down: palette.down, accent: palette.accent };
    coneRef.current = CONE_LINES.map((line) => {
      const s = chart.addSeries(
        LineSeries,
        {
          color: alpha(color[line.tone], line.key === "p50" ? 0.95 : 0.75),
          lineWidth: line.width,
          lineStyle: line.dash,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: false,
          title: line.label,
        },
        0,
      );
      s.setData([
        { time: lastBar.time as UTCTimestamp, value: lastBar.close },
        ...points.map((p) => ({ time: p.time as UTCTimestamp, value: p[line.key] })),
      ]);
      return s;
    });
    // Saat cone baru muncul (atau simbol/interval berganti), geser ke kanan tanpa mengubah zoom
    // supaya 20 bar proyeksi langsung terlihat.
    if (coneShownKey.current !== viewKey) {
      quiet();
      chart.timeScale().scrollToRealTime();
      coneShownKey.current = viewKey;
    }
  }, [props.cone, lastBar, palette, engine, viewKey]);

  // 11) Marker BUY (panah hijau di bawah candle entry) & SELL (panah merah di atas candle exit) — API resmi v5.
  useEffect(() => {
    const price = priceRef.current;
    if (!price) return;
    const list: SeriesMarker<Time>[] = (props.markers ?? [])
      .slice()
      .sort((a, b) => a.time - b.time)
      .map((m) =>
        m.side === "BUY"
          ? { time: m.time as UTCTimestamp, position: "belowBar", color: palette.up, shape: "arrowUp", text: m.text }
          : { time: m.time as UTCTimestamp, position: "aboveBar", color: palette.down, shape: "arrowDown", text: m.text },
      );
    if (markersRef.current && markersRef.current.series !== price) markersRef.current = null;
    if (!markersRef.current) {
      if (list.length === 0) return;
      markersRef.current = { series: price, api: createSeriesMarkers(price, list) };
    } else {
      markersRef.current.api.setMarkers(list);
    }
  }, [props.markers, palette, engine]);

  return (
    <div className="relative min-h-0 min-w-0 flex-1 bg-panel">
      <div ref={containerRef} data-chart-root className="absolute inset-0" />
      {props.children?.(engine, bars)}
    </div>
  );
}
