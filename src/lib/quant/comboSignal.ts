/**
 * Sinyal Combo 4-Way: konfluensi 4 pilar (aliran uang, anomali volume, struktur teknikal, relative strength).
 * Pure TypeScript. Pilar ke-4 memakai proxy relative strength vs indeks acuan (IHSG untuk IDX) sampai feed
 * foreign flow resmi tersedia; bila `foreignNetBuy` diisi, pilar memakai data itu dan labelnya ikut berubah.
 */
import type { MarketCode, OhlcBar } from "@/data/types";
import { ema } from "@/lib/ta/indicators";
import type { MtfAlignment, SetupBias } from "./adaptiveSetup";
import type { MoneyFlowSummary } from "./moneyFlow";

export type ComboScore = 0 | 1 | 2 | 3 | 4;
export type ComboLabel = "COMBO 4/4" | "COMBO 3/4" | "PARSIAL" | "LEMAH";
export type ComboPillarId = "flow" | "volume" | "technical" | "relativeStrength";

export interface ComboPillar {
  id: ComboPillarId;
  label: string;
  passed: boolean;
  detail: string;
  /** true = pilar memakai proxy (mis. RS vs IHSG), bukan data resmi. */
  isProxy?: boolean;
}

export interface ComboSignalResult {
  score: ComboScore;
  label: ComboLabel;
  pillars: ComboPillar[];
  excessReturn20Pct: number | null;
}

export const COMBO_FLOW_SCORE = 60;
export const COMBO_REL_VOL = 1.5;
export const COMBO_TECH_SCORE = 60;

export interface ComboInput {
  market: MarketCode | string;
  moneyFlow: MoneyFlowSummary | null;
  /** Bias setup (otomatis) aset. */
  bias: SetupBias | null;
  close: number;
  ema20: number | null;
  /** Skor teknikal/quant 0–100. */
  technicalScore: number | null;
  mtfAlignment?: MtfAlignment | null;
  /** Return 20 bar aset & indeks acuan, %. */
  assetReturn20Pct: number | null;
  benchmarkReturn20Pct: number | null;
  /** Nama indeks acuan untuk label (default IHSG untuk IDX). */
  benchmarkLabel?: string;
  /** Opsional: net foreign buy resmi (nilai). Bila angka, pilar ke-4 memakai data ini. */
  foreignNetBuy?: number | null;
}

const fmt = (v: number, d = 1) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d).replace(".", ",")}`;

/** Return `period` bar terakhir, %; null bila bar kurang. */
export function returnPct(bars: readonly OhlcBar[], period = 20): number | null {
  if (bars.length <= period) return null;
  const a = bars[bars.length - 1 - period].close;
  const b = bars[bars.length - 1].close;
  return a > 0 ? ((b - a) / a) * 100 : null;
}

export function lastEma(bars: readonly OhlcBar[], period = 20): number | null {
  return ema(bars.map((b) => b.close), period).at(-1) ?? null;
}

export function comboLabel(score: number): ComboLabel {
  return score >= 4 ? "COMBO 4/4" : score === 3 ? "COMBO 3/4" : score === 2 ? "PARSIAL" : "LEMAH";
}

export function evaluateComboSignal(input: ComboInput): ComboSignalResult {
  const mf = input.moneyFlow;
  const idx = input.market === "IDX";
  const pillars: ComboPillar[] = [];

  // 1. Aliran uang.
  const flowOk = !!mf && (mf.status === "AKUMULASI" || mf.score >= COMBO_FLOW_SCORE);
  pillars.push({ id: "flow", label: "Aliran Uang", passed: flowOk, detail: mf ? `${mf.status} (skor ${mf.score})` : "Data aliran uang belum tersedia." });

  // 2. Anomali volume.
  const volOk = !!mf && mf.relVol >= COMBO_REL_VOL;
  pillars.push({ id: "volume", label: "Anomali Volume", passed: volOk, detail: mf ? `Volume ${mf.relVol.toFixed(2).replace(".", ",")}× rata-rata 20 bar` : "Data volume belum tersedia." });

  // 3. Struktur teknikal: close > EMA20, skor ≥ 60, bukan counter-trend; IDX juga wajib bias LONG.
  const aboveEma = input.ema20 !== null && input.close > input.ema20;
  const scoreOk = input.technicalScore !== null && input.technicalScore >= COMBO_TECH_SCORE;
  const notCounter = input.mtfAlignment !== "COUNTER_TREND";
  const biasOk = !idx || input.bias === "LONG";
  const techOk = aboveEma && scoreOk && notCounter && biasOk;
  const techParts = [
    input.ema20 === null ? "EMA20 belum tersedia" : aboveEma ? "close > EMA20" : "close ≤ EMA20",
    `skor ${input.technicalScore ?? "—"}`,
    ...(idx ? [`bias ${input.bias ?? "—"}`] : []),
    ...(input.mtfAlignment === "COUNTER_TREND" ? ["counter-trend"] : []),
  ];
  pillars.push({ id: "technical", label: "Struktur Teknikal", passed: techOk, detail: techParts.join(" · ") });

  // 4. Foreign net buy (data resmi) atau proxy RS vs indeks acuan.
  const bench = input.benchmarkLabel ?? (idx ? "IHSG" : "indeks acuan");
  let excessReturn20Pct: number | null = null;
  if (input.assetReturn20Pct !== null && input.benchmarkReturn20Pct !== null) {
    excessReturn20Pct = Math.round((input.assetReturn20Pct - input.benchmarkReturn20Pct) * 100) / 100;
  }
  if (typeof input.foreignNetBuy === "number" && Number.isFinite(input.foreignNetBuy)) {
    pillars.push({
      id: "relativeStrength",
      label: "Foreign Net Buy",
      passed: input.foreignNetBuy > 0,
      detail: input.foreignNetBuy > 0 ? "Asing net buy" : input.foreignNetBuy < 0 ? "Asing net sell" : "Asing netral",
      isProxy: false,
    });
  } else {
    pillars.push({
      id: "relativeStrength",
      label: `Proxy RS vs ${bench}`,
      passed: excessReturn20Pct !== null && excessReturn20Pct > 0,
      detail: excessReturn20Pct === null ? `Return 20 bar ${bench} belum tersedia.` : `Return 20 bar ${fmt(input.assetReturn20Pct!)}% vs ${bench} ${fmt(input.benchmarkReturn20Pct!)}% (selisih ${fmt(excessReturn20Pct)} pp)`,
      isProxy: true,
    });
  }

  const score = pillars.filter((p) => p.passed).length as ComboScore;
  return { score, label: comboLabel(score), pillars, excessReturn20Pct };
}
