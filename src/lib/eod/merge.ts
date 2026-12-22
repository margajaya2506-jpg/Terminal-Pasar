/** Gabungkan hasil EOD scan ke baris Screener, dengan harga live diutamakan bila tersedia. Pure TypeScript. */
import { assetKey } from "@/data/assetRegistry";
import type { Asset, AssetMeta, LiveQuote, QuantGrade } from "@/data/types";
import { mergeAsset } from "@/lib/market/mergeAsset";
import { toScreenerRow, type ScreenerRow } from "@/lib/market/screener";
import type { EodDecision, EodItem, EodMoneyFlow, EodScreenerData } from "./schema";

export interface EodScreenerRow extends ScreenerRow {
  decisionStatus: EodDecision | null;
  moneyFlowStatus: EodMoneyFlow | null;
  comboScore: number | null;
  cmf20: number | null;
  /** Asal harga yang tampil. */
  priceSource: "live" | "eod" | "mock";
  /** Baris berasal dari / diperkaya hasil EOD scan. */
  fromEod: boolean;
}

const GRADE_RANK: Record<string, number> = { "A+": 8, A: 7, "A-": 6, "B+": 5, B: 4, "B-": 3, "C+": 2, C: 1 };

/** Kuartil dari peringkat skor di antara item EOD (4 = 25% teratas). */
export function eodQuartiles(items: readonly EodItem[]): Map<string, 1 | 2 | 3 | 4> {
  const sorted = [...items].sort((a, b) => b.score - a.score);
  const out = new Map<string, 1 | 2 | 3 | 4>();
  sorted.forEach((it, i) => out.set(it.symbol, (4 - Math.min(3, Math.floor((i / Math.max(1, sorted.length)) * 4))) as 1 | 2 | 3 | 4));
  return out;
}

const plainRow = (r: ScreenerRow): EodScreenerRow => ({
  ...r,
  decisionStatus: null,
  moneyFlowStatus: null,
  comboScore: null,
  cmf20: null,
  priceSource: r.quoteSource === "mock" ? "mock" : "live",
  fromEod: false,
});

/** Terapkan item EOD ke baris: skor/grade/keputusan dari EOD; harga live dipertahankan, selain itu close EOD. */
export function applyEod(row: ScreenerRow, it: EodItem, quartile: 1 | 2 | 3 | 4): EodScreenerRow {
  const live = row.quoteSource !== "mock" && row.last > 0;
  const last = live ? row.last : it.close;
  const volume = live ? row.volume : it.volume;
  return {
    ...row,
    last,
    changePct: live ? row.changePct : it.changePct,
    change: live ? row.change : it.close - it.close / (1 + it.changePct / 100),
    volume,
    value: last * volume,
    relVol: it.relVol ?? row.relVol,
    pattern: it.pattern,
    bias: it.bias,
    grade: it.grade as QuantGrade,
    gradeRank: GRADE_RANK[it.grade] ?? 0,
    mlWinProb: it.mlWinProb,
    score: it.score,
    quartile,
    decisionStatus: it.decisionStatus,
    moneyFlowStatus: it.moneyFlowStatus,
    comboScore: it.comboScore,
    cmf20: it.cmf20,
    priceSource: live ? "live" : "eod",
    fromEod: true,
  };
}

export interface MergeEodOptions {
  /** Tambahkan saham universe EOD yang belum ada di daftar aset (untuk scope ALL/IDX). */
  includeExtras: boolean;
  /** Quote live per `MARKET:SYMBOL` (dipakai untuk baris tambahan). */
  liveQuotes?: Record<string, LiveQuote>;
  /** Metadata untuk simbol IDX di luar registry (resolver dinamis). */
  metaFor: (symbol: string) => AssetMeta | null;
}

/**
 * Baris Screener = aset scope (diperkaya EOD untuk saham IDX) + baris tambahan dari universe EOD.
 * Tanpa data EOD (atau `items` kosong) hasilnya sama dengan screener sebelumnya.
 */
export function mergeEodRows(assets: readonly Asset[], eod: EodScreenerData | null, opts: MergeEodOptions): EodScreenerRow[] {
  const base = assets.map(toScreenerRow);
  if (!eod || eod.items.length === 0) return base.map(plainRow);
  const bySymbol = new Map(eod.items.map((it) => [it.symbol, it]));
  const q = eodQuartiles(eod.items);
  const seen = new Set<string>();
  const rows = base.map((r) => {
    if (r.market !== "IDX") return plainRow(r);
    const it = bySymbol.get(r.symbol);
    if (!it) return plainRow(r);
    seen.add(r.symbol);
    return applyEod(r, it, q.get(it.symbol) ?? 1);
  });
  if (!opts.includeExtras) return rows;
  for (const it of eod.items) {
    if (seen.has(it.symbol)) continue;
    const meta = opts.metaFor(it.symbol);
    if (!meta) continue;
    const quote = opts.liveQuotes?.[assetKey(meta.market, meta.symbol)];
    const asset = mergeAsset({ ...meta, name: it.name ?? meta.name }, quote && quote.source !== "mock" ? quote : undefined);
    rows.push(applyEod(toScreenerRow(asset), it, q.get(it.symbol) ?? 1));
  }
  return rows;
}

export type DecisionFilter = "ALL" | EodDecision;
export type FlowFilter = "ALL" | EodMoneyFlow;
export type ComboFilter = "ALL" | "GE3" | "EQ4";

/** Filter cepat Keputusan / Aliran Uang / Combo. Baris tanpa data EOD hanya lolos bila filter "Semua". */
export function filterEodRows<T extends Pick<EodScreenerRow, "decisionStatus" | "moneyFlowStatus" | "comboScore">>(rows: readonly T[], f: { decision: DecisionFilter; flow: FlowFilter; combo: ComboFilter }): T[] {
  return rows.filter(
    (r) =>
      (f.decision === "ALL" || r.decisionStatus === f.decision) &&
      (f.flow === "ALL" || r.moneyFlowStatus === f.flow) &&
      (f.combo === "ALL" || (r.comboScore !== null && r.comboScore >= (f.combo === "EQ4" ? 4 : 3))),
  );
}
