import { FALLBACK_QUOTES, assetKey } from "@/data/assetRegistry";
import { getQuantProfile } from "@/data/mockMarketData";
import type { OhlcResponse, QuantResponse } from "@/data/types";
import { runQuant } from "@/lib/quant/engine";
import { round } from "@/lib/quant/stats";
import { microstructure } from "@/lib/quant/ticks";
import { getOhlc, type OhlcServiceDeps } from "./ohlcService";
import { resolveAssetMeta } from "./symbols";
import { TTLCache } from "./ttlCache";

export const QUANT_TTL_MS = 5 * 60_000;

export interface QuantServiceDeps extends OhlcServiceDeps {
  quantCache?: TTLCache<QuantResponse>;
}

const g = globalThis as unknown as { __tpQuantCache?: TTLCache<QuantResponse> };
const sharedCache = (g.__tpQuantCache ??= new TTLCache<QuantResponse>());

/**
 * Bentuk respons dari OHLC harian 1Y. Pure (tanpa I/O) supaya mudah diuji.
 * `null` bila histori < 30 bar dan simbol tidak punya profil cadangan (ticker dinamis).
 */
export function buildQuantResponse(ohlc: OhlcResponse, decimals: number, nowMs: number, benchmark?: OhlcResponse | null): QuantResponse | null {
  // Acuan RS hanya dari data live (IHSG cadangan tidak dipakai).
  const benchmarkBars = benchmark && benchmark.status === "live" ? benchmark.bars : null;
  const run = runQuant(ohlc.bars, { market: ohlc.market, symbol: ohlc.symbol, decimals }, { benchmarkBars });
  const updatedAt = new Date(nowMs).toISOString();
  /** Presisi angka turunan (cone, ATR): 2 digit lebih halus dari harga. */
  const dp = decimals + 2;
  if (!run) {
    const key = ohlc.key;
    const last = ohlc.bars.at(-1)?.close ?? FALLBACK_QUOTES[key]?.last ?? 0;
    const profile = getQuantProfile(key, last);
    if (!profile) return null;
    return {
      key,
      status: "mock",
      source: "fallback",
      updatedAt,
      historyBars: ohlc.bars.length,
      profile,
      cone: [],
      cone20Pct: { up1s: 0, down1s: 0 },
      microstructure: microstructure(ohlc.market, decimals, last),
      atr: null,
      moneyFlow: null,
      araArb: null,
      combo: null,
    };
  }
  return {
    key: ohlc.key,
    status: ohlc.status === "live" ? "live" : "mock",
    source: "engine",
    updatedAt,
    historyBars: run.historyBars,
    profile: run.profile,
    cone: (run.cone?.points ?? []).map((pt) => ({
      time: pt.time,
      step: pt.step,
      p05: round(pt.p05, dp),
      p16: round(pt.p16, dp),
      p50: round(pt.p50, dp),
      p84: round(pt.p84, dp),
      p95: round(pt.p95, dp),
    })),
    cone20Pct: { up1s: run.cone?.summary.up1s ?? 0, down1s: run.cone?.summary.down1s ?? 0 },
    microstructure: run.microstructure,
    moneyFlow: run.moneyFlow,
    araArb: run.araArb,
    combo: run.combo,
    atr: run.atr === null ? null : round(run.atr, dp),
    diagnostics: {
      pattern: run.pattern.code,
      patternReason: run.pattern.reason,
      barrierSamples: run.barrier.samples,
      barrierWins: run.barrier.wins,
      barrierLosses: run.barrier.losses,
      barrierTimeouts: run.barrier.timeouts,
      coneSigma: run.cone ? Number(run.cone.sigma.toFixed(5)) : null,
      ...run.scores.diagnostics,
    },
  };
}

/**
 * Quant untuk satu simbol (OHLC harian 1Y), termasuk ticker dinamis.
 * `null` bila simbol tidak valid atau histori tidak cukup (route membedakan keduanya lewat `resolveAssetMeta`).
 */
export async function getQuant(market: string, symbol: string, deps: QuantServiceDeps = {}): Promise<QuantResponse | null> {
  const meta = resolveAssetMeta(market, symbol);
  if (!meta) return null;
  const key = assetKey(meta.market, meta.symbol);
  const cache = deps.quantCache ?? sharedCache;
  const hit = cache.get(key);
  if (hit) return hit;
  const [ohlc, benchmark] = await Promise.all([
    getOhlc({ market: meta.market, symbol: meta.symbol, interval: "1D", range: "1Y" }, deps),
    // Acuan relative strength saham IDX: IHSG (^JKSE).
    meta.market === "IDX" ? getOhlc({ market: "INDEX", symbol: "COMPOSITE", interval: "1D", range: "1Y" }, deps) : Promise.resolve(null),
  ]);
  if (!ohlc) return null;
  const res = buildQuantResponse(ohlc, ohlc.decimals ?? meta.decimals, (deps.now ?? Date.now)(), benchmark);
  if (!res) return null;
  cache.set(key, res, QUANT_TTL_MS);
  return res;
}
