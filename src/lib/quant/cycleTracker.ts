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
