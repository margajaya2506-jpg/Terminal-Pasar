/**
 * Katalog indikator untuk modal Indicators.
 * `available: false` = belum dibangun (ditandai badge "Segera").
 * `feature` = bukan garis indikator, melainkan fitur chart Quant Engine (Cone, Auto Setup).
 */
import type { OhlcBar } from "@/data/types";
import { atrBands, bollinger, closesOf, dssBressert, ema, macd, rsi, sma, toLinePoints, vwap, type LinePoint } from "./indicators";

export type IndicatorCategory = "technicals" | "fundamentals" | "kejora";
export type IndicatorKind = "indicators" | "strategies" | "profiles" | "patterns";
export type IndicatorPane = "overlay" | "rsi" | "macd" | "dss";

export interface IndicatorDef {
  id: string;
  name: string;
  short: string;
  category: IndicatorCategory;
  kind: IndicatorKind;
  pane: IndicatorPane;
  description: string;
  available: boolean;
  phase?: string;
  feature?: "cone" | "autoSetup";
}

export const INDICATOR_CATALOG: IndicatorDef[] = [
  { id: "sma20", name: "Simple Moving Average (20)", short: "SMA 20", category: "technicals", kind: "indicators", pane: "overlay", description: "Rata-rata 20 bar.", available: true },
  { id: "sma50", name: "Simple Moving Average (50)", short: "SMA 50", category: "technicals", kind: "indicators", pane: "overlay", description: "Rata-rata 50 bar.", available: true },
  { id: "sma200", name: "Simple Moving Average (200)", short: "SMA 200", category: "technicals", kind: "indicators", pane: "overlay", description: "Rata-rata 200 bar (tren jangka panjang).", available: true },
  { id: "ema9", name: "Exponential Moving Average (9)", short: "EMA 9", category: "technicals", kind: "indicators", pane: "overlay", description: "EMA cepat 9 bar.", available: true },
  { id: "ema21", name: "Exponential Moving Average (21)", short: "EMA 21", category: "technicals", kind: "indicators", pane: "overlay", description: "EMA 21 bar.", available: true },
  { id: "ema50", name: "Exponential Moving Average (50)", short: "EMA 50", category: "technicals", kind: "indicators", pane: "overlay", description: "EMA 50 bar.", available: true },
  { id: "bb", name: "Bollinger Bands (20, 2)", short: "BB 20,2", category: "technicals", kind: "indicators", pane: "overlay", description: "SMA 20 ± 2 standar deviasi.", available: true },
  { id: "vwap", name: "VWAP", short: "VWAP", category: "technicals", kind: "indicators", pane: "overlay", description: "Harga rata-rata tertimbang volume (reset harian untuk intraday).", available: true },
  { id: "atrBands", name: "ATR Bands (EMA 20 ± 2×ATR 14)", short: "ATR Bands", category: "technicals", kind: "indicators", pane: "overlay", description: "Kanal volatilitas berbasis ATR.", available: true },
  { id: "rsi14", name: "Relative Strength Index (14)", short: "RSI 14", category: "technicals", kind: "indicators", pane: "rsi", description: "Osilator momentum 0–100, referensi 70/30.", available: true },
  { id: "dss", name: "DSS Bressert (13, 8, 3)", short: "DSS", category: "technicals", kind: "indicators", pane: "dss", description: "Double Smoothed Stochastic untuk membaca siklus (cycle low/high), referensi 80/20.", available: true },
  { id: "macd", name: "MACD (12, 26, 9)", short: "MACD", category: "technicals", kind: "indicators", pane: "macd", description: "Garis MACD, signal, dan histogram.", available: true },

  { id: "volProfile", name: "Volume Profile (Visible Range)", short: "VPVR", category: "technicals", kind: "profiles", pane: "overlay", description: "Distribusi volume per level harga.", available: false, phase: "Segera" },
  { id: "pe", name: "P/E Ratio", short: "P/E", category: "fundamentals", kind: "indicators", pane: "overlay", description: "Rasio harga terhadap laba.", available: false, phase: "Segera" },
  { id: "epsGrowth", name: "EPS Growth (YoY)", short: "EPS YoY", category: "fundamentals", kind: "indicators", pane: "overlay", description: "Pertumbuhan laba per saham.", available: false, phase: "Segera" },
  { id: "revGrowth", name: "Revenue Growth (YoY)", short: "Rev YoY", category: "fundamentals", kind: "indicators", pane: "overlay", description: "Pertumbuhan pendapatan.", available: false, phase: "Segera" },
  { id: "divYield", name: "Dividend Yield", short: "Div Yld", category: "fundamentals", kind: "indicators", pane: "overlay", description: "Imbal hasil dividen.", available: false, phase: "Segera" },
  { id: "kqAutoSetup", name: "Triple-Barrier Auto Setup", short: "Auto Setup", category: "kejora", kind: "strategies", pane: "overlay", description: "Entry, SL −1.25×ATR, dan TP +2.5×ATR dari Quant Engine (fraksi harga BEI).", available: true, feature: "autoSetup" },
  { id: "kqCone", name: "20-Bar Probability Cone", short: "Cone 20", category: "kejora", kind: "profiles", pane: "overlay", description: "Proyeksi P95/P84/P50/P16/P05 harga 20 bar ke depan (log-normal).", available: true, feature: "cone" },
  { id: "kqPatterns", name: "Kejora Pattern Scanner", short: "Patterns", category: "kejora", kind: "patterns", pane: "overlay", description: "Deteksi Cup & Handle, HTF, VCP, dll.", available: false, phase: "Segera" },
  { id: "kqMl", name: "ML Win Probability", short: "ML Prob", category: "kejora", kind: "profiles", pane: "overlay", description: "Probabilitas menang model ML per setup.", available: false, phase: "Segera" },
];

export const INDICATOR_MAP: Record<string, IndicatorDef> = Object.fromEntries(INDICATOR_CATALOG.map((d) => [d.id, d]));

export const DEFAULT_FAVORITE_INDICATORS = ["ema21", "sma50", "rsi14", "macd", "dss"];

/** Satu garis yang digambar di chart. */
export interface IndicatorLine {
  id: string;
  label: string;
  color: string;
  style: "line" | "histogram";
  points: LinePoint[];
  /** Untuk histogram: warna per titik (positif/negatif). */
  colors?: string[];
  dashed?: boolean;
}

export interface IndicatorOutput {
  id: string;
  pane: IndicatorPane;
  lines: IndicatorLine[];
  /** Garis referensi horizontal (mis. RSI 70/30). */
  levels?: number[];
}

const C = {
  sma20: "#f59e0b",
  sma50: "#38bdf8",
  sma200: "#e879f9",
  ema9: "#a3e635",
  ema21: "#fb923c",
  ema50: "#22d3ee",
  band: "#818cf8",
  vwap: "#facc15",
  atr: "#2dd4bf",
  rsi: "#c084fc",
  macd: "#38bdf8",
  signal: "#fb923c",
  dss: "#38bdf8",
  dssSignal: "#fb923c",
  up: "#22c55e",
  down: "#f43f5e",
};

/** Hitung keluaran indikator untuk chart. `intraday` mengaktifkan reset harian VWAP. */
export function computeIndicator(id: string, bars: readonly OhlcBar[], opts: { intraday?: boolean } = {}): IndicatorOutput | null {
  const closes = closesOf(bars);
  const line = (lid: string, label: string, color: string, values: (number | null)[], dashed = false): IndicatorLine => ({
    id: lid,
    label,
    color,
    style: "line",
    points: toLinePoints(bars, values),
    dashed,
  });
  switch (id) {
    case "sma20":
    case "sma50":
    case "sma200": {
      const p = Number(id.slice(3));
      return { id, pane: "overlay", lines: [line(id, `SMA ${p}`, C[id], sma(closes, p))] };
    }
    case "ema9":
    case "ema21":
    case "ema50": {
      const p = Number(id.slice(3));
      return { id, pane: "overlay", lines: [line(id, `EMA ${p}`, C[id], ema(closes, p))] };
    }
    case "bb": {
      const b = bollinger(closes, 20, 2);
      return {
        id,
        pane: "overlay",
        lines: [line("bb.u", "BB upper", C.band, b.upper), line("bb.m", "BB basis", C.band, b.middle, true), line("bb.l", "BB lower", C.band, b.lower)],
      };
    }
    case "vwap":
      return { id, pane: "overlay", lines: [line(id, "VWAP", C.vwap, vwap(bars, { resetDaily: opts.intraday, utcOffsetSeconds: 0 }))] };
    case "atrBands": {
      const b = atrBands(bars, 20, 14, 2);
      return {
        id,
        pane: "overlay",
        lines: [line("atr.u", "ATR upper", C.atr, b.upper), line("atr.m", "ATR basis", C.atr, b.middle, true), line("atr.l", "ATR lower", C.atr, b.lower)],
      };
    }
    case "rsi14":
      return { id, pane: "rsi", lines: [line(id, "RSI 14", C.rsi, rsi(closes, 14))], levels: [70, 30] };
    case "dss": {
      const d = dssBressert(bars, 13, 8, 3);
      return { id, pane: "dss", lines: [line("dss.d", "DSS", C.dss, d.dss), line("dss.s", "Signal", C.dssSignal, d.signal)], levels: [80, 20] };
    }
    case "macd": {
      const m = macd(closes, 12, 26, 9);
      const hist = toLinePoints(bars, m.histogram);
      return {
        id,
        pane: "macd",
        lines: [
          { id: "macd.h", label: "Histogram", color: C.up, style: "histogram", points: hist, colors: hist.map((p) => (p.value >= 0 ? `${C.up}99` : `${C.down}99`)) },
          line("macd.m", "MACD", C.macd, m.macd),
          line("macd.s", "Signal", C.signal, m.signal),
        ],
        levels: [0],
      };
    }
    default:
      return null;
  }
}
