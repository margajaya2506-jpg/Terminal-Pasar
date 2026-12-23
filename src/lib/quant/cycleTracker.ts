/**
 * Cycle Window Tracker (Cycle Theory): melacak jarak dari cycle low terakhir terhadap jendela standar
 * Daily Cycle Low (DCL, 35–65 bar harian) dan Weekly Cycle Low (WCL, 26–34 bar mingguan).
 * Pure TypeScript, hanya memakai bar s.d. bar terakhir (tanpa look-ahead).
 */
import type { ChartInterval, OhlcBar } from "@/data/types";
import { dssBressert } from "@/lib/ta/indicators";

export type CycleType = "DCL" | "WCL";
export type CyclePhase = "EARLY" | "MID" | "LOW_WINDOW" | "EXTENDED";
export type DssCross = "CROSS_UP" | "CROSS_DOWN" | "NEUTRAL";

export interface CycleWindow {
  cycleType: CycleType;
  /** Indeks bar cycle low terakhir di `bars`. */
  lastCycleLowIndex: number;
  lowTime: number;
  lowPrice: number;
  /** `dss` = swing low saat DSS ≤ 30; `fallback` = low terdalam yang sudah memantul (DSS belum pernah oversold). */
  source: "dss" | "fallback";
  barsSinceLow: number;
  windowMin: number;
  windowMax: number;
  phase: CyclePhase;
  dssValue: number | null;
  dssCross: DssCross;
}

export const CYCLE_WINDOWS: Record<CycleType, [number, number]> = { DCL: [35, 65], WCL: [26, 34] };
/** Swing low = low terendah di antara `PIVOT_LEFT` bar sebelum dan `PIVOT_RIGHT` bar sesudahnya. */
export const PIVOT_LEFT = 5;
export const PIVOT_RIGHT = 3;
/** Batas DSS untuk swing low siklus. */
export const CYCLE_DSS_OVERSOLD = 30;

export function cycleTypeFor(interval: ChartInterval): CycleType | null {
  return interval === "1D" ? "DCL" : interval === "1W" ? "WCL" : null;
}

export function cyclePhase(barsSinceLow: number, windowMin: number, windowMax: number): CyclePhase {
  if (barsSinceLow < windowMin * 0.6) return "EARLY";
  if (barsSinceLow < windowMin) return "MID";
  if (barsSinceLow <= windowMax) return "LOW_WINDOW";
  return "EXTENDED";
}

/** Persilangan DSS terhadap signal di bar terakhir. */
export function dssCrossAt(dss: readonly (number | null)[], signal: readonly (number | null)[], i: number): DssCross {
  const d0 = dss[i - 1];
  const s0 = signal[i - 1];
  const d1 = dss[i];
  const s1 = signal[i];
  if (d0 == null || s0 == null || d1 == null || s1 == null) return "NEUTRAL";
  if (d0 <= s0 && d1 > s1) return "CROSS_UP";
  if (d0 >= s0 && d1 < s1) return "CROSS_DOWN";
  return "NEUTRAL";
}

/** Swing low terkonfirmasi di `k` (butuh `PIVOT_RIGHT` bar sesudahnya, semuanya ≤ indeks terakhir). */
function isSwingLow(bars: readonly OhlcBar[], k: number, last: number): boolean {
  if (k - PIVOT_LEFT < 0 || k + PIVOT_RIGHT > last) return false;
  const low = bars[k].low;
  for (let j = k - PIVOT_LEFT; j <= k + PIVOT_RIGHT; j++) {
    if (j === k) continue;
    // Low kembar di kiri: ambil yang pertama; di kanan: harus lebih tinggi.
    if (j < k ? bars[j].low < low : bars[j].low <= low) return false;
  }
  return true;
}

export function analyzeCycleWindow(bars: readonly OhlcBar[], interval: ChartInterval): CycleWindow | null {
  const cycleType = cycleTypeFor(interval);
  if (!cycleType || bars.length < 2) return null;
  const [windowMin, windowMax] = CYCLE_WINDOWS[cycleType];
  const last = bars.length - 1;
  const { dss, signal } = dssBressert(bars);
  // Swing low signifikan: juga low terendah dalam setengah jendela minimum sebelumnya.
  const significance = Math.ceil(windowMin / 2);

  let idx = -1;
  let source: CycleWindow["source"] = "dss";
  for (let k = last - PIVOT_RIGHT; k >= PIVOT_LEFT; k--) {
    const d = dss[k];
    if (d === null || d > CYCLE_DSS_OVERSOLD || !isSwingLow(bars, k, last)) continue;
    let lowest = true;
    for (let j = Math.max(0, k - significance); j < k; j++) {
      if (bars[j].low < bars[k].low) {
        lowest = false;
        break;
      }
    }
    if (lowest) {
      idx = k;
      break;
    }
  }

  if (idx < 0) {
    // Cadangan: low terdalam dalam 1,5× jendela maksimum terakhir yang sudah diikuti pantulan.
    source = "fallback";
    const lookback = Math.ceil(windowMax * 1.5);
    let best = -1;
    for (let k = Math.max(0, last - lookback); k < last; k++) {
      if (best < 0 || bars[k].low < bars[best].low) best = k;
    }
    if (best >= 0) {
      let rebound = false;
      for (let j = best + 1; j <= last; j++) if (bars[j].close > bars[best].low) rebound = true;
      if (rebound) idx = best;
    }
  }
  if (idx < 0) return null;

  const barsSinceLow = last - idx;
  return {
    cycleType,
    lastCycleLowIndex: idx,
    lowTime: bars[idx].time,
    lowPrice: bars[idx].low,
    source,
    barsSinceLow,
    windowMin,
    windowMax,
    phase: cyclePhase(barsSinceLow, windowMin, windowMax),
    dssValue: dss[last],
    dssCross: dssCrossAt(dss, signal, last),
  };
}

const PHASE_TEXT: Record<CyclePhase, string> = {
  EARLY: "awal siklus: cycle low baru saja terbentuk, biasanya fase naik",
  MID: "pertengahan siklus: belum masuk jendela cycle low",
  LOW_WINDOW: "masuk jendela cycle low: waspadai pembentukan dasar siklus berikutnya",
  EXTENDED: "melewati jendela standar: siklus memanjang, cycle low bisa terlambat atau sudah terlewat",
};

/** Teks pill, mis. `DCL · Bar 44 (Jendela 35–65)` atau `WCL · Mgg 29 (Jendela 26–34)`. */
export function formatCycleWindow(c: CycleWindow): string {
  return `${c.cycleType} · ${c.cycleType === "WCL" ? "Mgg" : "Bar"} ${c.barsSinceLow} (Jendela ${c.windowMin}–${c.windowMax})`;
}

/** Tooltip edukatif untuk pill cycle. */
export function cycleWindowTitle(c: CycleWindow): string {
  const unit = c.cycleType === "WCL" ? "minggu" : "bar harian";
  const name = c.cycleType === "WCL" ? "Weekly Cycle Low" : "Daily Cycle Low";
  const cross = c.dssCross === "CROSS_UP" ? " DSS baru memotong ke atas signal." : c.dssCross === "CROSS_DOWN" ? " DSS baru memotong ke bawah signal." : "";
  const dss = c.dssValue === null ? "" : ` DSS ${c.dssValue.toFixed(1)}.`;
  const src = c.source === "dss" ? "swing low saat DSS ≤ 30" : "low terdalam yang sudah memantul (DSS belum oversold)";
  return `${name}: ${c.barsSinceLow} ${unit} sejak cycle low terakhir (${src}). Jendela standar ${c.windowMin}–${c.windowMax} ${unit}; ${PHASE_TEXT[c.phase]}.${dss}${cross} Edukasi, bukan sinyal pasti.`;
}

export const isCycleAlert = (c: CycleWindow) => c.phase === "LOW_WINDOW" || c.phase === "EXTENDED";

/* ================================================================== */
/* v1.3 — Full Cycle Map: DCL · HCL · WCL · 4YCL                       */
/* ================================================================== */
/*
 * Semua deteksi hanya memakai `bars` yang diberikan (saat Bar Replay: bar yang sudah tampil), jadi tidak ada
 * look-ahead. Proyeksi jendela berikutnya dan fase 4 tahun adalah estimasi siklikal edukatif, bukan sinyal pasti.
 */

export type CycleAssetClass = "CRYPTO" | "US" | "IDX" | "MACRO";

export const DAY_SEC = 86_400;
export const WEEK_SEC = 7 * DAY_SEC;

/** Jarak minimum antar-DCL (bar harian) dan antar-WCL (minggu) agar konsolidasi yang sama tidak ditandai dua kali. */
export const DCL_MIN_SPACING = 28;
export const WCL_MIN_SPACING = 18;
/** Half Cycle Low: 22–38 bar setelah DCL. */
export const HCL_RANGE: [number, number] = [22, 38];
/** Jendela WCL: standar 28–32 minggu, extended s.d. 34 minggu. */
export const WCL_WINDOW: [number, number] = [28, 32];
export const WCL_EXTENDED_MAX = 34;
/** Pivot mingguan (lebih sedikit bar karena timeframe besar). */
export const WCL_PIVOT_LEFT = 4;
export const WCL_PIVOT_RIGHT = 2;
/** Siklus 4 tahun: ~1.460 hari = ~3 tahun bull (1.095 hari) + ~1 tahun bear. */
export const FOUR_YEAR_DAYS = 1_460;
export const BULL_PHASE_DAYS = 1_095;
/** Jangkar 4-Year Cycle Low Bitcoin (UTC). */
export const CRYPTO_4YCL_ANCHORS = ["2015-01-14", "2018-12-15", "2022-11-21"] as const;
/** Zona bottom & konfluensi WCL: ±16 minggu dari target 4YCL. */
export const FOUR_YEAR_ZONE_WEEKS = 16;
/** Jendela pencarian major cycle low non-crypto (minggu). */
export const MAJOR_LOW_WINDOW_WEEKS: [number, number] = [180, 220];

export const assetClassForMarket = (market: string): CycleAssetClass =>
  market === "CRYPTO" ? "CRYPTO" : market === "US" ? "US" : market === "IDX" ? "IDX" : "MACRO";

export interface DclMark {
  index: number;
  time: number;
  price: number;
  /** Jarak bar dari DCL sebelumnya (`null` untuk DCL pertama). */
  barsFromPrev: number | null;
  source: "dss" | "fallback";
}

export interface HclMark {
  index: number;
  time: number;
  price: number;
  /** Jarak bar dari DCL yang mendahuluinya. */
  barsFromDcl: number;
}

/** Rentang waktu (detik) yang bisa melewati bar terakhir (proyeksi). */
export interface TimeSpan {
  startTime: number;
  endTime: number;
}

export interface WclMark extends TimeSpan {
  /** Indeks minggu di seri mingguan. */
  weekIndex: number;
  /** Rentang indeks bar di timeframe aktif (1D: hari-hari dalam minggu itu; 1W: satu bar). */
  startIndex: number;
  endIndex: number;
  /** Waktu & harga low mingguan. */
  time: number;
  price: number;
  weeksFromPrev: number | null;
  is4YclConfluence: boolean;
}

export interface DclLayer {
  marks: DclMark[];
  hcls: HclMark[];
  /** Jendela DCL berikutnya dalam indeks bar: [DCL terakhir + 35, DCL terakhir + 65]. */
  projection: { startIndex: number; endIndex: number } & TimeSpan;
  barsSinceLow: number;
  windowMin: number;
  windowMax: number;
  phase: CyclePhase;
  dssValue: number | null;
  dssCross: DssCross;
}

export interface WclLayer {
  marks: WclMark[];
  /** Pita proyeksi WCL berikutnya: minggu ke-28 s.d. ke-34 sejak WCL terakhir (bisa di masa depan). */
  projection: TimeSpan & { extendedFrom: number; is4YclConfluence: boolean };
  weeksSinceLow: number;
  windowMin: number;
  windowMax: number;
  extendedMax: number;
  phase: CyclePhase;
  dssValue: number | null;
  dssCross: DssCross;
}

export type FourYearPhaseKind = "BULL_3Y" | "BEAR_1Y";
export type FourYearStatusPhase = FourYearPhaseKind | "BOTTOM_ZONE_4YCL";

export interface FourYearSegment extends TimeSpan {
  kind: FourYearPhaseKind;
}

export interface FourYearStatus {
  phase: FourYearStatusPhase;
  /** Fase bull/bear yang sedang berjalan (di dalam zona bottom pun tetap dicatat). */
  basePhase: FourYearPhaseKind;
  daysInPhase: number;
  /** Sisa hari menuju transisi berikutnya (bull → bear, bear → 4YCL, zona bottom → selesai zona). */
  daysToTransition: number;
  nextTransition: "BEAR_1Y" | "4YCL" | "BULL_3Y";
  /** 4YCL terdekat ke depan (estimasi) dan jaraknya dalam hari (negatif bila target sudah lewat). */
  next4YclTime: number;
  daysTo4Ycl: number;
}

export interface FourYearLayer {
  method: "CRYPTO_ANCHOR" | "DETECTED_LOW";
  /** Waktu 4-Year Cycle Low: jangkar/hasil deteksi plus proyeksi. */
  lows: { time: number; projected: boolean }[];
  segments: FourYearSegment[];
  status: FourYearStatus;
}

export interface FullCycleMap {
  interval: "1D" | "1W";
  assetClass: CycleAssetClass;
  /** Hanya di 1D. */
  dcl: DclLayer | null;
  wcl: WclLayer | null;
  fourYear: FourYearLayer | null;
  /** Waktu bar terakhir yang dianalisis. */
  asOf: number;
  /** Perkiraan jumlah bar per hari kalender (untuk memproyeksikan waktu ke indeks logis chart). */
  barsPerDay: number;
}

const utcDay = (t: number) => Math.floor(t / DAY_SEC);
/** Awal minggu (Senin 00:00 UTC) untuk waktu `t`. 1970-01-01 adalah Kamis. */
export const weekStartOf = (t: number) => {
  const d = utcDay(t);
  return (d - ((d + 3) % 7)) * DAY_SEC;
};
const parseUtcDate = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 1000;

export interface WeeklySeries {
  bars: OhlcBar[];
  /** Rentang indeks bar sumber per minggu. */
  ranges: [number, number][];
}

/** Agregasi bar harian menjadi candle mingguan (Senin–Minggu, UTC); murni tanpa fetch. */
export function aggregateWeekly(bars: readonly OhlcBar[]): WeeklySeries {
  const out: OhlcBar[] = [];
  const ranges: [number, number][] = [];
  let curWeek = Number.NaN;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const w = weekStartOf(b.time);
    if (w !== curWeek) {
      curWeek = w;
      out.push({ time: w, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume ?? 0 });
      ranges.push([i, i]);
    } else {
      const wb = out[out.length - 1];
      wb.high = Math.max(wb.high, b.high);
      wb.low = Math.min(wb.low, b.low);
      wb.close = b.close;
      wb.volume += b.volume ?? 0;
      ranges[ranges.length - 1][1] = i;
    }
  }
  return { bars: out, ranges };
}

/** Perkiraan bar per hari kalender dari ≤ 120 bar terakhir (saham ~5/7, crypto 1, mingguan 1/7). */
export function estimateBarsPerDay(bars: readonly OhlcBar[]): number {
  if (bars.length < 2) return 1;
  const from = Math.max(0, bars.length - 120);
  const days = (bars[bars.length - 1].time - bars[from].time) / DAY_SEC;
  return days > 0 ? (bars.length - 1 - from) / days : 1;
}

/**
 * Waktu → indeks logis chart. Di dalam data: indeks bar pertama dengan waktu ≥ `t` (diinterpolasi);
 * di luar data: diekstrapolasi dengan `barsPerDay`. Dipakai overlay untuk menggambar proyeksi di kanan bar terakhir.
 */
export function timeToLogical(bars: readonly { time: number }[], t: number, barsPerDay: number): number {
  const n = bars.length;
  if (n === 0) return 0;
  if (t <= bars[0].time) return -((bars[0].time - t) / DAY_SEC) * barsPerDay;
  const last = bars[n - 1].time;
  if (t >= last) return n - 1 + ((t - last) / DAY_SEC) * barsPerDay;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time <= t) lo = mid;
    else hi = mid;
  }
  const span = bars[hi].time - bars[lo].time;
  return span > 0 ? lo + (t - bars[lo].time) / span : lo;
}

function isPivotLow(bars: readonly OhlcBar[], k: number, last: number, left: number, right: number): boolean {
  if (k - left < 0 || k + right > last) return false;
  const low = bars[k].low;
  for (let j = k - left; j <= k + right; j++) {
    if (j === k) continue;
    if (j < k ? bars[j].low < low : bars[j].low <= low) return false;
  }
  return true;
}

/** Pilih pivot berurutan dengan jarak minimum; pivot yang terlalu dekat menggantikan yang sebelumnya bila lebih rendah. */
function spacedLows(candidates: readonly number[], bars: readonly OhlcBar[], minSpacing: number): number[] {
  const out: number[] = [];
  for (const k of candidates) {
    const prev = out[out.length - 1];
    if (prev !== undefined && k - prev < minSpacing) {
      if (bars[k].low < bars[prev].low) out[out.length - 1] = k;
    } else out.push(k);
  }
  return out;
}

/** Low terdalam dalam `lookback` bar terakhir yang sudah diikuti close lebih tinggi (cadangan bila DSS belum oversold). */
function deepestReboundLow(bars: readonly OhlcBar[], lookback: number): number {
  const last = bars.length - 1;
  let best = -1;
  for (let k = Math.max(0, last - lookback); k < last; k++) if (best < 0 || bars[k].low < bars[best].low) best = k;
  if (best < 0) return -1;
  for (let j = best + 1; j <= last; j++) if (bars[j].close > bars[best].low) return best;
  return -1;
}

/** Seluruh DCL historis di data harian. */
export function detectDailyCycleLows(bars: readonly OhlcBar[], dss: readonly (number | null)[]): DclMark[] {
  const last = bars.length - 1;
  const candidates: number[] = [];
  for (let k = PIVOT_LEFT; k <= last - PIVOT_RIGHT; k++) {
    const d = dss[k];
    if (d !== null && d <= CYCLE_DSS_OVERSOLD && isPivotLow(bars, k, last, PIVOT_LEFT, PIVOT_RIGHT)) candidates.push(k);
  }
  let idx = spacedLows(candidates, bars, DCL_MIN_SPACING);
  let source: DclMark["source"] = "dss";
  if (idx.length === 0) {
    const fb = deepestReboundLow(bars, Math.ceil(CYCLE_WINDOWS.DCL[1] * 1.5));
    if (fb < 0) return [];
    idx = [fb];
    source = "fallback";
  }
  return idx.map((k, i) => ({ index: k, time: bars[k].time, price: bars[k].low, barsFromPrev: i > 0 ? k - idx[i - 1] : null, source }));
}

/** Half Cycle Low setelah tiap DCL: pivot minor terendah 22–38 bar sesudahnya, lebih tinggi dari DCL, sebelum DCL berikutnya. */
export function detectHalfCycleLows(bars: readonly OhlcBar[], dcls: readonly DclMark[]): HclMark[] {
  const last = bars.length - 1;
  const out: HclMark[] = [];
  dcls.forEach((d, n) => {
    const nextDcl = dcls[n + 1]?.index ?? Infinity;
    let best = -1;
    for (let k = d.index + HCL_RANGE[0]; k <= Math.min(d.index + HCL_RANGE[1], last - 2, nextDcl - 1); k++) {
      if (!isPivotLow(bars, k, last, 3, 2) || bars[k].low <= d.price) continue;
      if (best < 0 || bars[k].low < bars[best].low) best = k;
    }
    if (best >= 0) out.push({ index: best, time: bars[best].time, price: bars[best].low, barsFromDcl: best - d.index });
  });
  return out;
}

/** Waktu 4YCL (detik) yang dekat dengan rentang data, termasuk proyeksi berulang ~1.460 hari. */
function cryptoFourYearLows(untilTime: number): { time: number; projected: boolean }[] {
  const lows = CRYPTO_4YCL_ANCHORS.map((d) => ({ time: parseUtcDate(d), projected: false }));
  let t = lows[lows.length - 1].time;
  while (t <= untilTime + FOUR_YEAR_DAYS * DAY_SEC) {
    t += FOUR_YEAR_DAYS * DAY_SEC;
    lows.push({ time: t, projected: true });
  }
  return lows;
}

/** Major cycle low non-crypto: low mingguan terendah, lalu low terendah 180–220 minggu sebelum/sesudahnya. */
function detectedFourYearLows(weekly: readonly OhlcBar[], untilTime: number): { time: number; projected: boolean }[] {
  if (weekly.length === 0) return [];
  let a = 0;
  for (let k = 1; k < weekly.length; k++) if (weekly[k].low < weekly[a].low) a = k;
  const found = [a];
  const [wMin, wMax] = MAJOR_LOW_WINDOW_WEEKS;
  for (let cur = a; ; ) {
    if (cur + wMin > weekly.length - 1) break;
    let best = -1;
    for (let k = cur + wMin; k <= Math.min(cur + wMax, weekly.length - 1); k++) if (best < 0 || weekly[k].low < weekly[best].low) best = k;
    found.push(best);
    cur = best;
  }
  for (let cur = a; ; ) {
    if (cur - wMin < 0) break;
    let best = -1;
    for (let k = cur - wMin; k >= Math.max(0, cur - wMax); k--) if (best < 0 || weekly[k].low < weekly[best].low) best = k;
    found.unshift(best);
    cur = best;
  }
  const lows = found.map((k) => ({ time: weekly[k].time, projected: false }));
  let t = lows[lows.length - 1].time;
  while (t <= untilTime + FOUR_YEAR_DAYS * DAY_SEC) {
    t += FOUR_YEAR_DAYS * DAY_SEC;
    lows.push({ time: t, projected: true });
  }
  return lows;
}

/** Segmen bull ~3 tahun lalu bear sampai 4YCL berikutnya, untuk tiap pasangan 4YCL berurutan. */
export function fourYearSegments(lows: readonly { time: number }[]): FourYearSegment[] {
  const out: FourYearSegment[] = [];
  for (let i = 0; i + 1 < lows.length; i++) {
    const a = lows[i].time;
    const b = lows[i + 1].time;
    const bullEnd = Math.min(b, a + BULL_PHASE_DAYS * DAY_SEC);
    out.push({ kind: "BULL_3Y", startTime: a, endTime: bullEnd });
    if (bullEnd < b) out.push({ kind: "BEAR_1Y", startTime: bullEnd, endTime: b });
  }
  return out;
}

/** Status fase 4 tahun pada waktu `t`. */
export function fourYearStatusAt(lows: readonly { time: number }[], t: number): FourYearStatus | null {
  const segs = fourYearSegments(lows);
  const seg = segs.find((s) => t >= s.startTime && t < s.endTime);
  if (!seg) return null;
  const days = (x: number) => Math.round(x / DAY_SEC);
  const zone = FOUR_YEAR_ZONE_WEEKS * WEEK_SEC;
  const next = lows.find((l) => l.time > t) ?? lows[lows.length - 1];
  const prev = [...lows].reverse().find((l) => l.time <= t) ?? lows[0];
  const nearest = Math.abs(t - prev.time) <= Math.abs(next.time - t) ? prev : next;
  const inZone = Math.abs(t - nearest.time) <= zone;
  if (inZone) {
    const zoneStart = nearest.time - zone;
    return {
      phase: "BOTTOM_ZONE_4YCL",
      basePhase: seg.kind,
      daysInPhase: days(t - zoneStart),
      daysToTransition: days(nearest.time + zone - t),
      nextTransition: "BULL_3Y",
      next4YclTime: nearest.time,
      daysTo4Ycl: days(nearest.time - t),
    };
  }
  return {
    phase: seg.kind,
    basePhase: seg.kind,
    daysInPhase: days(t - seg.startTime),
    daysToTransition: days(seg.endTime - t),
    nextTransition: seg.kind === "BULL_3Y" ? "BEAR_1Y" : "4YCL",
    next4YclTime: next.time,
    daysTo4Ycl: days(next.time - t),
  };
}

const nearFourYearLow = (lows: readonly { time: number }[], t: number) =>
  lows.some((l) => Math.abs(l.time - t) <= FOUR_YEAR_ZONE_WEEKS * WEEK_SEC);

/**
 * Peta siklus lengkap untuk 1D/1W (intraday → `null`). DCL & HCL hanya di 1D; WCL dari agregasi mingguan (1D)
 * atau bar mingguan langsung (1W); 4YCL dari jangkar Bitcoin (crypto) atau major low terdeteksi (aset lain).
 */
export function analyzeFullCycleMap(bars: readonly OhlcBar[], interval: ChartInterval, assetClass: CycleAssetClass): FullCycleMap | null {
  if ((interval !== "1D" && interval !== "1W") || bars.length < 2) return null;
  const last = bars.length - 1;
  const asOf = bars[last].time;
  const barsPerDay = estimateBarsPerDay(bars);

  // Seri mingguan (dipakai WCL & deteksi major low).
  const weekly: WeeklySeries = interval === "1W" ? { bars: [...bars], ranges: bars.map((_, i) => [i, i] as [number, number]) } : aggregateWeekly(bars);

  // 4YCL lebih dulu (dibutuhkan untuk flag konfluensi WCL).
  const lows4y = assetClass === "CRYPTO" ? cryptoFourYearLows(asOf) : detectedFourYearLows(weekly.bars, asOf);
  const status4y = lows4y.length >= 2 ? fourYearStatusAt(lows4y, asOf) : null;
  const fourYear: FourYearLayer | null = status4y
    ? { method: assetClass === "CRYPTO" ? "CRYPTO_ANCHOR" : "DETECTED_LOW", lows: lows4y, segments: fourYearSegments(lows4y), status: status4y }
    : null;

  // DCL & HCL (1D).
  let dcl: DclLayer | null = null;
  if (interval === "1D") {
    const { dss, signal } = dssBressert(bars);
    const marks = detectDailyCycleLows(bars, dss);
    if (marks.length > 0) {
      const lastDcl = marks[marks.length - 1];
      const [wMin, wMax] = CYCLE_WINDOWS.DCL;
      const startIndex = lastDcl.index + wMin;
      const endIndex = lastDcl.index + wMax;
      const idxToTime = (i: number) => (i <= last ? bars[i].time : asOf + ((i - last) / barsPerDay) * DAY_SEC);
      const barsSinceLow = last - lastDcl.index;
      dcl = {
        marks,
        hcls: detectHalfCycleLows(bars, marks),
        projection: { startIndex, endIndex, startTime: idxToTime(startIndex), endTime: idxToTime(endIndex) },
        barsSinceLow,
        windowMin: wMin,
        windowMax: wMax,
        phase: cyclePhase(barsSinceLow, wMin, wMax),
        dssValue: dss[last],
        dssCross: dssCrossAt(dss, signal, last),
      };
    }
  }

  // WCL.
  let wcl: WclLayer | null = null;
  const wb = weekly.bars;
  if (wb.length >= WCL_PIVOT_LEFT + WCL_PIVOT_RIGHT + 1) {
    const { dss: wdss, signal: wsig } = dssBressert(wb);
    const wl = wb.length - 1;
    const candidates: number[] = [];
    for (let k = WCL_PIVOT_LEFT; k <= wl - WCL_PIVOT_RIGHT; k++) {
      if (!isPivotLow(wb, k, wl, WCL_PIVOT_LEFT, WCL_PIVOT_RIGHT)) continue;
      const d = wdss[k];
      // DSS mingguan butuh ~40 minggu pemanasan; sebelum itu pakai low terendah 26 minggu sebelumnya sebagai syarat.
      const ok = d !== null ? d <= CYCLE_DSS_OVERSOLD : wb.slice(Math.max(0, k - 26), k).every((x) => x.low >= wb[k].low);
      if (ok) candidates.push(k);
    }
    const idx = spacedLows(candidates, wb, WCL_MIN_SPACING);
    if (idx.length > 0) {
      const marks: WclMark[] = idx.map((k, i) => ({
        weekIndex: k,
        startIndex: weekly.ranges[k][0],
        endIndex: weekly.ranges[k][1],
        startTime: wb[k].time,
        endTime: wb[k].time + WEEK_SEC,
        time: wb[k].time,
        price: wb[k].low,
        weeksFromPrev: i > 0 ? k - idx[i - 1] : null,
        is4YclConfluence: nearFourYearLow(lows4y, wb[k].time),
      }));
      const lastW = marks[marks.length - 1];
      const pStart = lastW.time + WCL_WINDOW[0] * WEEK_SEC;
      const pEnd = lastW.time + (WCL_EXTENDED_MAX + 1) * WEEK_SEC;
      const weeksSinceLow = wl - lastW.weekIndex;
      wcl = {
        marks,
        projection: { startTime: pStart, endTime: pEnd, extendedFrom: lastW.time + (WCL_WINDOW[1] + 1) * WEEK_SEC, is4YclConfluence: nearFourYearLow(lows4y, (pStart + pEnd) / 2) },
        weeksSinceLow,
        windowMin: WCL_WINDOW[0],
        windowMax: WCL_WINDOW[1],
        extendedMax: WCL_EXTENDED_MAX,
        phase: cyclePhase(weeksSinceLow, WCL_WINDOW[0], WCL_EXTENDED_MAX),
        dssValue: wdss[wl],
        dssCross: dssCrossAt(wdss, wsig, wl),
      };
    }
  }

  return { interval, assetClass, dcl, wcl, fourYear, asOf, barsPerDay };
}

/* ---------------- teks HUD ---------------- */

export const CYCLE_DISCLAIMER = "Estimasi siklikal edukatif, bukan sinyal pasti.";
const dssText = (label: string, v: number | null, cross: DssCross) =>
  `DSS ${label} ${v === null ? "belum tersedia" : v.toFixed(1)}${cross === "CROSS_UP" ? " (baru memotong ke atas signal)" : cross === "CROSS_DOWN" ? " (baru memotong ke bawah signal)" : ""}.`;

export const formatDclPill = (d: DclLayer) => `DCL · Bar ${d.barsSinceLow}/${d.windowMin}–${d.windowMax}`;
export const formatWclPill = (w: WclLayer) => `WCL · Mgg ${w.weeksSinceLow}/${w.windowMin}–${w.extendedMax}`;
export function formatFourYearPill(f: FourYearLayer): string {
  const s = f.status;
  if (s.phase === "BOTTOM_ZONE_4YCL") return "4Y · Zona Bottom";
  return `4Y · ${s.phase === "BULL_3Y" ? "Bull" : "Bear"} · Sisa ~${s.daysToTransition}h`;
}

export function dclPillTitle(d: DclLayer): string {
  return `Daily Cycle Low: ${d.barsSinceLow} bar sejak DCL terakhir; jendela ideal ${d.windowMin}–${d.windowMax} bar (${PHASE_TEXT[d.phase]}). ${d.marks.length} DCL historis, ${d.hcls.length} Half Cycle Low. ${dssText("harian", d.dssValue, d.dssCross)} ${CYCLE_DISCLAIMER}`;
}

export function wclPillTitle(w: WclLayer): string {
  const conf = w.projection.is4YclConfluence ? " Jendela WCL berikutnya bertepatan dengan zona 4YCL." : "";
  return `Weekly Cycle Low: ${w.weeksSinceLow} minggu sejak WCL terakhir; jendela standar ${w.windowMin}–${w.windowMax} minggu, extended s.d. ${w.extendedMax} (${PHASE_TEXT[w.phase]}).${conf} ${dssText("mingguan", w.dssValue, w.dssCross)} ${CYCLE_DISCLAIMER}`;
}

export function fourYearPillTitle(f: FourYearLayer): string {
  const s = f.status;
  const basis =
    f.method === "CRYPTO_ANCHOR"
      ? "Jangkar siklus 4 tahun Bitcoin (2015-01-14, 2018-12-15, 2022-11-21), diulang tiap ~1.460 hari"
      : "Major cycle low terdeteksi dari data (low terendah, jendela ~180–220 minggu); batas fase adalah estimasi";
  const target = new Date(s.next4YclTime * 1000).toISOString().slice(0, 10);
  const phase =
    s.phase === "BOTTOM_ZONE_4YCL"
      ? `Zona bottom 4YCL (±${FOUR_YEAR_ZONE_WEEKS} minggu dari target ${target}); zona berakhir dalam ~${s.daysToTransition} hari.`
      : `Fase ${s.phase === "BULL_3Y" ? "Bull ~3 tahun" : "Bear ~1 tahun"}, hari ke-${s.daysInPhase}; ~${s.daysToTransition} hari menuju ${s.nextTransition === "BEAR_1Y" ? "fase Bear" : "4-Year Cycle Low"} (target ${target}).`;
  return `4-Year Cycle: ${phase} ${basis}. ${CYCLE_DISCLAIMER}`;
}
