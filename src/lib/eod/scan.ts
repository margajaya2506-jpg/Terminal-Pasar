/**
 * EOD screener massal (dipakai `scripts/eod-scan.mjs` / GitHub Actions; bisa diuji dengan fetch tiruan).
 * Menarik OHLCV harian 1Y IHSG + universe IDX dari Yahoo (concurrency terbatas + jeda), lalu menjalankan
 * Quant Engine, Money Flow, Decision Gate, dan Combo 4-Way per saham.
 */
import type { OhlcBar } from "@/data/types";
import { mapWithConcurrency } from "@/lib/market/concurrency";
import type { FetchLike } from "@/lib/market/http";
import { fetchYahooOhlc } from "@/lib/market/providers/yahoo";
import { returnPct } from "@/lib/quant/comboSignal";
import { evaluateDecision } from "@/lib/quant/decisionGate";
import { runQuant } from "@/lib/quant/engine";
import { evaluateMarketRegime, type MarketRegime } from "@/lib/quant/marketRegime";
import type { EodItem, EodScreenerData } from "./schema";

export const EOD_CONCURRENCY = 4;
export const EOD_DELAY_MS = 300;
export const EOD_TIMEOUT_MS = 12_000;

const r = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

/** Hitung satu item EOD dari bar harian saham + konteks IHSG. `null` bila histori kurang. */
export function scanSymbol(symbol: string, bars: readonly OhlcBar[], ctx: { benchmarkBars: readonly OhlcBar[] | null; regime: MarketRegime | null; name?: string }): EodItem | null {
  const run = runQuant(bars, { market: "IDX", symbol, decimals: 0 }, { benchmarkBars: ctx.benchmarkBars });
  if (!run) return null;
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2];
  const lv = run.profile.levels;
  const decision = evaluateDecision({
    market: "IDX",
    setup: { bias: run.profile.bias, autoBias: run.profile.bias, entry: lv.entry, stopLoss: lv.stopLoss, target1: lv.target1 },
    moneyFlow: run.moneyFlow,
    araArb: run.araArb,
    marketRegime: ctx.regime,
  });
  return {
    symbol,
    name: ctx.name,
    close: last.close,
    changePct: prev && prev.close > 0 ? r(((last.close - prev.close) / prev.close) * 100) : 0,
    volume: last.volume,
    grade: run.profile.pattern.grade,
    score: run.profile.stats.score,
    bias: run.profile.bias,
    pattern: run.profile.pattern.code,
    mlWinProb: run.profile.mlWinProb,
    decisionStatus: decision.status,
    moneyFlowStatus: run.moneyFlow?.status ?? null,
    cmf20: run.moneyFlow?.cmf20 ?? null,
    relVol: run.moneyFlow?.relVol ?? null,
    comboScore: run.combo.score,
    comboLabel: run.combo.label,
    excessReturn20Pct: run.combo.excessReturn20Pct,
    avgDailyTurnover: run.moneyFlow?.avgDailyTurnover ?? null,
    hasRecentAraArb: run.araArb.hasRecentAraArb,
    entry: lv.entry,
    stopLoss: lv.stopLoss,
    target1: lv.target1,
  };
}

export interface EodScanOptions {
  symbols: readonly string[];
  fetchImpl: FetchLike;
  concurrency?: number;
  delayMs?: number;
  timeoutMs?: number;
  now?: () => number;
  log?: (msg: string) => void;
}

async function fetchDaily(providerSymbol: string, opts: EodScanOptions): Promise<OhlcBar[]> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(new Error("timeout")), opts.timeoutMs ?? EOD_TIMEOUT_MS);
  try {
    // Candle hari ini yang belum lengkap (volume 0) dibuang.
    return (await fetchYahooOhlc(providerSymbol, "1y", "1d", { fetchImpl: opts.fetchImpl, signal: ctl.signal })).filter((b) => b.close > 0);
  } finally {
    clearTimeout(t);
  }
}

const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

export async function runEodScan(opts: EodScanOptions): Promise<EodScreenerData> {
  const log = opts.log ?? (() => undefined);
  const now = opts.now ?? Date.now;
  let benchmarkBars: OhlcBar[] | null = null;
  try {
    benchmarkBars = await fetchDaily("^JKSE", opts);
    log(`IHSG: ${benchmarkBars.length} bar`);
  } catch (e) {
    log(`IHSG gagal: ${e instanceof Error ? e.message : String(e)}`);
  }
  const regime = benchmarkBars ? (evaluateMarketRegime(benchmarkBars)?.regime ?? null) : null;
  const delay = opts.delayMs ?? EOD_DELAY_MS;
  const results = await mapWithConcurrency(opts.symbols, opts.concurrency ?? EOD_CONCURRENCY, async (symbol) => {
    if (delay > 0) await sleep(delay);
    const bars = await fetchDaily(`${symbol}.JK`, opts);
    const item = scanSymbol(symbol, bars, { benchmarkBars, regime });
    if (!item) throw new Error(`histori kurang (${bars.length} bar)`);
    return item;
  });
  const items: EodItem[] = [];
  const failed: string[] = [];
  results.forEach((res, i) => {
    if (res.status === "fulfilled") items.push(res.value);
    else {
      failed.push(opts.symbols[i]);
      log(`${opts.symbols[i]} gagal: ${res.reason instanceof Error ? res.reason.message : String(res.reason)}`);
    }
  });
  items.sort((a, b) => b.comboScore - a.comboScore || b.score - a.score);
  return {
    version: 1,
    generatedAt: new Date(now()).toISOString(),
    source: "yahoo-eod",
    marketRegime: regime,
    benchmarkReturn20Pct: benchmarkBars ? (() => { const v = returnPct(benchmarkBars, 20); return v === null ? null : r(v); })() : null,
    totalScanned: opts.symbols.length,
    totalSuccess: items.length,
    failed,
    items,
  };
}
