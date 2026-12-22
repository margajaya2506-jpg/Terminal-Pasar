/**
 * Gate keputusan setup: LAYAK / TUNGGU / HINDARI + checklist alasan. Pure TypeScript.
 * Termasuk deteksi ARA/ARB BEI dari 3 bar harian terakhir. Hasil untuk riset & edukasi, bukan rekomendasi.
 */
import type { MarketCode, OhlcBar } from "@/data/types";
import type { MtfAlignment, SetupBias } from "./adaptiveSetup";
import type { MarketRegime } from "./marketRegime";
import type { MoneyFlowSummary } from "./moneyFlow";

export type DecisionStatus = "LAYAK" | "TUNGGU" | "HINDARI";
/** ok = lolos, warn = tahan ke TUNGGU, block = HINDARI. */
export type GateSeverity = "ok" | "warn" | "block";

export interface DecisionGateItem {
  id: "direction" | "mtf" | "risk" | "rr" | "liquidity" | "araArb" | "moneyFlow" | "regime";
  label: string;
  passed: boolean;
  severity: GateSeverity;
  detail: string;
}

/* ---------------- ARA / ARB ---------------- */

/** Batas Auto Rejection Atas BEI per harga acuan: Rp50–200 ±35%, Rp200–5.000 ±25%, > Rp5.000 ±20%. */
export function araLimitPct(prevClose: number): number {
  if (prevClose <= 200) return 35;
  if (prevClose <= 5_000) return 25;
  return 20;
}
/** Batas Auto Rejection Bawah yang dipakai deteksi (aturan BEI berubah-ubah antara 15% dan 20%; dipakai 15%). */
export const ARB_LIMIT_PCT = 15;
/** "Mendekati batas" = ≥ 90% dari batas. */
export const ARA_ARB_NEAR = 0.9;
/** Candle terkunci (high = low) dengan perubahan ≥ 10% dianggap ARA/ARB. */
export const LOCKED_MOVE_PCT = 10;

export interface AraArbEvent {
  time: number;
  type: "ARA" | "ARB";
  changePct: number;
  locked: boolean;
}

/** Cek 3 bar harian terakhir (khusus IDX). */
export function detectAraArb(bars: readonly OhlcBar[], market: MarketCode | string, lookback = 3): { hasRecentAraArb: boolean; events: AraArbEvent[] } {
  const events: AraArbEvent[] = [];
  if (market !== "IDX") return { hasRecentAraArb: false, events };
  for (let i = Math.max(1, bars.length - lookback); i < bars.length; i++) {
    const prev = bars[i - 1].close;
    const b = bars[i];
    if (!(prev > 0)) continue;
    const chg = ((b.close - prev) / prev) * 100;
    const locked = b.high === b.low;
    const ara = chg >= araLimitPct(prev) * ARA_ARB_NEAR || (locked && chg >= LOCKED_MOVE_PCT);
    const arb = chg <= -ARB_LIMIT_PCT * ARA_ARB_NEAR || (locked && chg <= -LOCKED_MOVE_PCT);
    if (ara || arb) events.push({ time: b.time, type: ara ? "ARA" : "ARB", changePct: Math.round(chg * 100) / 100, locked });
  }
  return { hasRecentAraArb: events.length > 0, events };
}

/* ---------------- Gate ---------------- */

export const RISK_OK_PCT = 6;
export const RISK_MAX_PCT = 8;
export const MIN_RR = 1.2;
/** Likuiditas minimal IDX: rata-rata nilai transaksi harian Rp2 miliar. */
export const MIN_IDX_TURNOVER = 2_000_000_000;

export interface DecisionInput {
  market: MarketCode | string;
  setup: { bias: SetupBias; autoBias?: SetupBias; entry: number; stopLoss: number; target1: number };
  mtfAlignment?: MtfAlignment | null;
  moneyFlow?: MoneyFlowSummary | null;
  /** Bar harian untuk deteksi ARA/ARB (abaikan bila `araArb` sudah dihitung). */
  dailyBars?: readonly OhlcBar[];
  araArb?: { hasRecentAraArb: boolean; events: AraArbEvent[] } | null;
  marketRegime?: MarketRegime | null;
}

export interface DecisionResult {
  status: DecisionStatus;
  gates: DecisionGateItem[];
  hasRecentAraArb: boolean;
  araArbEvents: AraArbEvent[];
  riskPct: number;
  rr: number;
  summary: string;
}

const fmt = (v: number, d = 1) => v.toFixed(d).replace(".", ",");
const rupiah = (v: number) => `Rp${(v / 1e9).toFixed(2).replace(".", ",")} M`;

export function evaluateDecision(input: DecisionInput): DecisionResult {
  const { market, setup } = input;
  const idx = market === "IDX";
  const gates: DecisionGateItem[] = [];
  const add = (id: DecisionGateItem["id"], label: string, severity: GateSeverity, detail: string) => gates.push({ id, label, passed: severity === "ok", severity, detail });
  const autoBias = setup.autoBias ?? setup.bias;
  const mf = input.moneyFlow ?? null;

  // 1. Arah: IDX long-only.
  if (idx) {
    if (autoBias === "SHORT") add("direction", "Arah LONG-only BEI", "block", "Bias otomatis SHORT (downtrend): saham BEI hanya bisa dibeli, tunggu tren berbalik.");
    else if (setup.bias === "SHORT") add("direction", "Arah LONG-only BEI", "block", "Override SHORT tidak bisa dieksekusi di pasar reguler BEI.");
    else add("direction", "Arah LONG-only BEI", "ok", "Bias LONG sesuai aturan BEI.");
  }
  // MTF: counter-trend → tunggu.
  if (input.mtfAlignment === "COUNTER_TREND") add("mtf", "Searah tren besar (HTF)", "warn", "Berlawanan dengan tren timeframe besar.");
  else if (input.mtfAlignment === "ALIGNED") add("mtf", "Searah tren besar (HTF)", "ok", "Searah tren timeframe besar.");

  // 2. Risiko ke cut loss.
  const riskPct = setup.entry > 0 ? (Math.abs(setup.entry - setup.stopLoss) / setup.entry) * 100 : Infinity;
  add(
    "risk",
    `Risiko ke cut loss ≤ ${RISK_OK_PCT}%`,
    riskPct <= RISK_OK_PCT ? "ok" : riskPct <= RISK_MAX_PCT ? "warn" : "block",
    `Jarak SL ${fmt(riskPct)}% dari entry${riskPct > RISK_MAX_PCT ? " (terlalu lebar)" : riskPct > RISK_OK_PCT ? " (agak lebar)" : ""}.`,
  );

  // 3. R:R ke TP1.
  const risk = Math.abs(setup.entry - setup.stopLoss);
  const rr = risk > 0 ? Math.abs(setup.target1 - setup.entry) / risk : 0;
  add("rr", `R:R ke Target 1 ≥ ${fmt(MIN_RR)}×`, rr >= MIN_RR ? "ok" : "warn", `R:R ${fmt(rr, 2)}×.`);

  // 4. Likuiditas IDX.
  if (idx) {
    if (!mf) add("liquidity", "Likuiditas ≥ Rp2 M/hari", "warn", "Data volume harian belum tersedia.");
    else if (mf.avgDailyTurnover >= MIN_IDX_TURNOVER) add("liquidity", "Likuiditas ≥ Rp2 M/hari", "ok", `Rata-rata transaksi ${rupiah(mf.avgDailyTurnover)}/hari.`);
    else add("liquidity", "Likuiditas ≥ Rp2 M/hari", "block", `Tidak likuid: rata-rata transaksi ${rupiah(mf.avgDailyTurnover)}/hari.`);
  }

  // 5. ARA/ARB & distribusi.
  const araArb = input.araArb ?? (input.dailyBars ? detectAraArb(input.dailyBars, market) : { hasRecentAraArb: false, events: [] });
  if (idx) {
    add(
      "araArb",
      "Bebas ARA/ARB 3 hari",
      araArb.hasRecentAraArb ? "warn" : "ok",
      araArb.hasRecentAraArb ? araArb.events.map((e) => `${e.type} ${e.changePct >= 0 ? "+" : "−"}${fmt(Math.abs(e.changePct))}%${e.locked ? " (terkunci)" : ""}`).join(", ") + ": volatilitas ekstrem, tunggu stabil." : "Tidak ada candle ARA/ARB baru-baru ini.",
    );
  }
  if (mf) {
    const strong = mf.status === "DISTRIBUSI" && mf.score <= 25;
    add("moneyFlow", "Aliran uang tidak distribusi", mf.status === "DISTRIBUSI" ? (strong ? "block" : "warn") : "ok", `${mf.status} (skor ${mf.score}, CMF20 ${mf.cmf20 >= 0 ? "+" : "−"}${fmt(Math.abs(mf.cmf20), 2)}).`);
  }

  // 6. Mode pasar (IHSG) untuk saham IDX.
  if (idx && input.marketRegime) {
    const bad = input.marketRegime === "CRASH" || input.marketRegime === "BEARISH";
    add("regime", "Mode pasar IHSG kondusif", bad ? "warn" : "ok", bad ? `IHSG ${input.marketRegime}: kondisi pasar tidak kondusif.` : `IHSG ${input.marketRegime}.`);
  } else if (input.marketRegime === "CRASH") {
    add("regime", "Mode pasar kondusif", "warn", "Pasar CRASH: kondisi tidak kondusif.");
  }

  const status: DecisionStatus = gates.some((g) => g.severity === "block") ? "HINDARI" : gates.some((g) => g.severity === "warn") ? "TUNGGU" : "LAYAK";
  const failed = gates.filter((g) => !g.passed);
  const summary = status === "LAYAK" ? "Semua syarat setup terpenuhi." : `${failed.length} syarat belum terpenuhi: ${failed.map((g) => g.label).join(", ")}.`;
  return { status, gates, hasRecentAraArb: araArb.hasRecentAraArb, araArbEvents: araArb.events, riskPct: Math.round(riskPct * 100) / 100, rr: Math.round(rr * 100) / 100, summary };
}
