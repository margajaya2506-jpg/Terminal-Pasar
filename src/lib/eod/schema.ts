/** Skema `public/data/eod-screener.json` (hasil EOD scan GitHub Actions) + validasi aman. Pure TypeScript. */
import type { MarketRegime } from "@/lib/quant/marketRegime";

export type EodDecision = "LAYAK" | "TUNGGU" | "HINDARI";
export type EodMoneyFlow = "AKUMULASI" | "NETRAL" | "DISTRIBUSI";

export interface EodItem {
  symbol: string;
  name?: string;
  close: number;
  changePct: number;
  volume: number;
  grade: string;
  score: number;
  bias: "LONG" | "SHORT";
  pattern: string;
  mlWinProb: number;
  decisionStatus: EodDecision;
  moneyFlowStatus: EodMoneyFlow | null;
  cmf20: number | null;
  relVol: number | null;
  comboScore: number;
  comboLabel: string;
  excessReturn20Pct: number | null;
  avgDailyTurnover: number | null;
  hasRecentAraArb: boolean;
  entry: number;
  stopLoss: number;
  target1: number;
}

export interface EodScreenerData {
  version: 1;
  generatedAt: string | null;
  source: "yahoo-eod";
  marketRegime: MarketRegime | null;
  benchmarkReturn20Pct: number | null;
  totalScanned: number;
  totalSuccess: number;
  failed: string[];
  items: EodItem[];
}

export const EMPTY_EOD: EodScreenerData = {
  version: 1,
  generatedAt: null,
  source: "yahoo-eod",
  marketRegime: null,
  benchmarkReturn20Pct: null,
  totalScanned: 0,
  totalSuccess: 0,
  failed: [],
  items: [],
};

const DECISIONS = new Set(["LAYAK", "TUNGGU", "HINDARI"]);
const FLOWS = new Set(["AKUMULASI", "NETRAL", "DISTRIBUSI"]);
const REGIMES = new Set(["NORMAL", "CAUTIOUS", "BEARISH", "CRASH"]);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const numOrNull = (v: unknown) => (isNum(v) ? v : null);

function parseItem(raw: unknown): EodItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.symbol !== "string" || !/^[A-Z]{4}$/.test(r.symbol)) return null;
  if (!isNum(r.close) || r.close <= 0 || !isNum(r.changePct) || !isNum(r.score)) return null;
  if (typeof r.decisionStatus !== "string" || !DECISIONS.has(r.decisionStatus)) return null;
  if (!isNum(r.entry) || !isNum(r.stopLoss) || !isNum(r.target1)) return null;
  const combo = isNum(r.comboScore) ? Math.max(0, Math.min(4, Math.round(r.comboScore))) : 0;
  return {
    symbol: r.symbol,
    name: typeof r.name === "string" ? r.name : undefined,
    close: r.close,
    changePct: r.changePct,
    volume: isNum(r.volume) ? r.volume : 0,
    grade: typeof r.grade === "string" ? r.grade : "C",
    score: r.score,
    bias: r.bias === "SHORT" ? "SHORT" : "LONG",
    pattern: typeof r.pattern === "string" ? r.pattern : "—",
    mlWinProb: isNum(r.mlWinProb) ? r.mlWinProb : 0,
    decisionStatus: r.decisionStatus as EodDecision,
    moneyFlowStatus: typeof r.moneyFlowStatus === "string" && FLOWS.has(r.moneyFlowStatus) ? (r.moneyFlowStatus as EodMoneyFlow) : null,
    cmf20: numOrNull(r.cmf20),
    relVol: numOrNull(r.relVol),
    comboScore: combo,
    comboLabel: typeof r.comboLabel === "string" ? r.comboLabel : "",
    excessReturn20Pct: numOrNull(r.excessReturn20Pct),
    avgDailyTurnover: numOrNull(r.avgDailyTurnover),
    hasRecentAraArb: r.hasRecentAraArb === true,
    entry: r.entry,
    stopLoss: r.stopLoss,
    target1: r.target1,
  };
}

/**
 * Validasi JSON EOD. Mengembalikan `null` bila bentuk dasarnya salah; item yang rusak dibuang satu per satu
 * (file sebagian rusak tetap bisa dipakai).
 */
export function parseEodScreener(json: unknown): EodScreenerData | null {
  if (!json || typeof json !== "object") return null;
  const j = json as Record<string, unknown>;
  if (!Array.isArray(j.items)) return null;
  if (j.generatedAt !== null && j.generatedAt !== undefined && (typeof j.generatedAt !== "string" || Number.isNaN(Date.parse(j.generatedAt)))) return null;
  const items = j.items.map(parseItem).filter((x): x is EodItem => x !== null);
  return {
    version: 1,
    generatedAt: typeof j.generatedAt === "string" ? j.generatedAt : null,
    source: "yahoo-eod",
    marketRegime: typeof j.marketRegime === "string" && REGIMES.has(j.marketRegime) ? (j.marketRegime as MarketRegime) : null,
    benchmarkReturn20Pct: numOrNull(j.benchmarkReturn20Pct),
    totalScanned: isNum(j.totalScanned) ? j.totalScanned : items.length,
    totalSuccess: isNum(j.totalSuccess) ? j.totalSuccess : items.length,
    failed: Array.isArray(j.failed) ? j.failed.filter((x): x is string => typeof x === "string") : [],
    items,
  };
}

/** Label stempel waktu, mis. "EOD Scan · 22 Des 2026". */
export function eodStampLabel(generatedAt: string | null): string | null {
  if (!generatedAt) return null;
  const d = new Date(generatedAt);
  if (Number.isNaN(d.getTime())) return null;
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  // Tanggal bursa = tanggal WIB (UTC+7).
  const w = new Date(d.getTime() + 7 * 3_600_000);
  return `EOD Scan · ${w.getUTCDate()} ${months[w.getUTCMonth()]} ${w.getUTCFullYear()}`;
}
