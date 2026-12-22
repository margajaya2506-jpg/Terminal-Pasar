/**
 * Quant Engine — menggabungkan scoring, pola, triple-barrier, backtest, dan cone menjadi QuantProfile.
 * Pure: input OHLCV harian + metadata aset, output deterministik.
 */
import type { AssetMeta, OhlcBar, QuantProfile, QuantSubScores } from "@/data/types";
import { computeCone, type ConeResult } from "./cone";
import { detectPattern, type PatternResult } from "./patterns";
import { MIN_SCORING_BARS, SUB_SCORE_LABEL, computeScores, type ScoreResult } from "./scoring";
import { evaluateComboSignal, lastEma, returnPct, type ComboSignalResult } from "./comboSignal";
import { detectAraArb, type AraArbEvent } from "./decisionGate";
import { formatTickPrice } from "./format";
import { computeMoneyFlow, type MoneyFlowSummary } from "./moneyFlow";
import { round } from "./stats";
import { microstructure } from "./ticks";
import {
  SL_ATR,
  TP_ATR,
  VERTICAL_BARRIER,
  backtestHorizons,
  calibrateWinProb,
  computeLevels,
  expectedR,
  lastAtr,
  riskRewardOf,
  simulateBarriers,
  type BarrierStats,
} from "./tripleBarrier";

export interface QuantRun {
  profile: QuantProfile;
  cone: ConeResult | null;
  scores: ScoreResult;
  pattern: PatternResult;
  barrier: BarrierStats;
  atr: number;
  historyBars: number;
  microstructure: ReturnType<typeof microstructure>;
  /** Aliran uang (CMF20, OBV, VSA, turnover) dari OHLCV harian. */
  moneyFlow: MoneyFlowSummary | null;
  /** ARA/ARB 3 bar terakhir (IDX). */
  araArb: { hasRecentAraArb: boolean; events: AraArbEvent[] };
  /** Sinyal Combo 4-Way (pilar RS butuh `benchmarkBars`). */
  combo: ComboSignalResult;
}

export interface QuantRunOptions {
  /** OHLC harian indeks acuan (IHSG untuk IDX) untuk pilar relative strength. */
  benchmarkBars?: readonly OhlcBar[] | null;
  /** Net foreign buy resmi bila tersedia (menggantikan proxy RS). */
  foreignNetBuy?: number | null;
}

/** Dua sub-skor terkuat & terlemah, untuk brief. */
export function rankSubScores(sub: QuantSubScores) {
  const entries = (Object.keys(sub) as (keyof QuantSubScores)[]).map((k) => ({ key: k, label: SUB_SCORE_LABEL[k], value: sub[k] }));
  const sorted = [...entries].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  return { strongest: sorted.slice(0, 2), weakest: sorted.slice(-2).reverse() };
}

export function buildBrief(args: {
  pattern: PatternResult;
  bias: "LONG" | "SHORT";
  atr: number;
  decimals: number;
  market: AssetMeta["market"];
  barrier: BarrierStats;
  sub: QuantSubScores;
}) {
  const { strongest, weakest } = rankSubScores(args.sub);
  const fmt = (s: { label: string; value: number }) => `${s.label} ${s.value}`;
  const pct = (v: number) => `${(v * 100).toFixed(1).replace(".", ",")}%`;
  return [
    `${args.pattern.label} terdeteksi pada bar terakhir (${args.pattern.reason}).`,
    `Triple-Barrier ${args.bias} +${TP_ATR.toFixed(2)}×ATR / −${SL_ATR.toFixed(2)}×ATR (ATR14 ${formatTickPrice(args.atr, args.market, args.decimals)}, barrier vertikal ${VERTICAL_BARRIER} bar): base rate ${pct(args.barrier.baseRate)} dari ${args.barrier.samples} sampel.`,
    `Terkuat: ${strongest.map(fmt).join(", ")}; terlemah: ${weakest.map(fmt).join(", ")}.`,
  ].join(" ");
}

/** Jalankan seluruh engine. `null` bila bar < 30 atau ATR tidak tersedia. */
export function runQuant(bars: readonly OhlcBar[], meta: Pick<AssetMeta, "market" | "symbol" | "decimals">, opts: QuantRunOptions = {}): QuantRun | null {
  if (bars.length < MIN_SCORING_BARS) return null;
  const scores = computeScores(bars);
  const atrValue = lastAtr(bars);
  if (!scores || atrValue === null || atrValue <= 0) return null;
  const pattern = detectPattern(bars);
  const last = bars[bars.length - 1];
  const levels = computeLevels(scores.bias, last.close, atrValue, meta.market, meta.decimals);
  const barrier = simulateBarriers(bars, scores.bias);
  const mlWinProb = calibrateWinProb(barrier, scores.score);
  const rr = riskRewardOf(levels);
  const moneyFlow = computeMoneyFlow(bars);
  const profile: QuantProfile = {
    assetKey: `${meta.market}:${meta.symbol}`,
    bias: scores.bias,
    pattern: { code: pattern.code, label: pattern.label, grade: scores.grade },
    mlWinProb: round(mlWinProb, 4),
    baseRate: round(barrier.baseRate, 4),
    brief: buildBrief({ pattern, bias: scores.bias, atr: atrValue, decimals: meta.decimals, market: meta.market, barrier, sub: scores.subScores }),
    levels,
    stats: {
      riskReward: round(rr, 2),
      expectedR: round(expectedR(mlWinProb, rr), 2),
      score: scores.score,
      quartile: scores.quartile,
      subScores: scores.subScores,
    },
    backtest: backtestHorizons(bars, scores.bias),
  };
  return {
    profile,
    cone: computeCone(bars, { stepSeconds: 86_400 }),
    scores,
    pattern,
    barrier,
    atr: atrValue,
    historyBars: bars.length,
    microstructure: microstructure(meta.market, meta.decimals, last.close),
    moneyFlow,
    araArb: detectAraArb(bars, meta.market),
    combo: evaluateComboSignal({
      market: meta.market,
      moneyFlow,
      bias: scores.bias,
      close: last.close,
      ema20: lastEma(bars, 20),
      technicalScore: scores.score,
      assetReturn20Pct: returnPct(bars, 20),
      benchmarkReturn20Pct: opts.benchmarkBars ? returnPct(opts.benchmarkBars, 20) : null,
      foreignNetBuy: opts.foreignNetBuy ?? null,
    }),
  };
}
