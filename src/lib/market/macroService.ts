import { fallbackBondRows, fallbackEarnings, fallbackEconomicCalendar, fallbackIpos, FALLBACK_ECONOMY } from "@/data/macroData";
import type { MacroResponse, MacroStatus } from "@/data/macroTypes";
import { fredAdapter } from "@/lib/macro/adapters/fred";
import type { AdapterContext, MacroAdapter } from "@/lib/macro/adapters/types";
import { worldBankAdapter } from "@/lib/macro/adapters/worldBank";
import { BOND_COUNTRIES } from "@/lib/macro/bonds";
import { DEFAULT_TIMEOUT_MS, timeoutController, type FetchLike } from "./http";
import { TTLCache } from "./ttlCache";

export const MACRO_TTL_MS = 15 * 60_000;
/** Bila semua adapter gagal, coba lagi lebih cepat. */
export const MACRO_FALLBACK_TTL_MS = 2 * 60_000;

export interface MacroServiceDeps {
  fetchImpl?: FetchLike;
  now?: () => number;
  timeoutMs?: number;
  env?: Record<string, string | undefined>;
  cache?: TTLCache<MacroResponse>;
  adapters?: { economy?: MacroAdapter<MacroResponse["economy"]>[]; bonds?: MacroAdapter<MacroResponse["bonds"]["rows"]>[] };
}

const g = globalThis as unknown as { __tpMacroCache?: TTLCache<MacroResponse> };
const sharedCache = (g.__tpMacroCache ??= new TTLCache<MacroResponse>());

/** Jalankan adapter berurutan di atas data dasar; yang gagal/nonaktif dilewati. */
async function applyAdapters<T>(base: T, adapters: MacroAdapter<T>[], ctx: AdapterContext): Promise<{ data: T; source: string }> {
  let data = base;
  const used: string[] = [];
  for (const a of adapters) {
    try {
      const next = await a.run(data, ctx);
      if (next !== null) {
        data = next;
        used.push(a.id);
      }
    } catch {
      // Host diblokir/timeout → tetap pakai data sebelumnya.
    }
  }
  return { data, source: used.length ? used.join("+") : "fallback" };
}

/** Dataset cadangan lengkap (tanpa I/O). */
export function buildFallbackMacro(nowMs: number): MacroResponse {
  return {
    status: "mock",
    updatedAt: new Date(nowMs).toISOString(),
    sources: { bonds: "fallback", economy: "fallback", earnings: "fallback", ipo: "fallback", economicCalendar: "fallback" },
    bonds: { countries: BOND_COUNTRIES, rows: fallbackBondRows(nowMs) },
    economy: FALLBACK_ECONOMY,
    earnings: fallbackEarnings(nowMs),
    ipos: fallbackIpos(nowMs),
    economicCalendar: fallbackEconomicCalendar(nowMs),
  };
}

export function macroStatus(sources: MacroResponse["sources"]): MacroStatus {
  const live = Object.values(sources).filter((s) => s !== "fallback").length;
  return live === 0 ? "mock" : live === Object.keys(sources).length ? "live" : "partial";
}

export async function getMacro(depsIn: MacroServiceDeps = {}): Promise<MacroResponse> {
  const now = depsIn.now ?? Date.now;
  const cache = depsIn.cache ?? sharedCache;
  const cached = cache.get("macro");
  if (cached) return cached;
  const res = await cache.getOrLoad("macro", MACRO_TTL_MS, async () => {
    const nowMs = now();
    const base = buildFallbackMacro(nowMs);
    const t = timeoutController(depsIn.timeoutMs ?? DEFAULT_TIMEOUT_MS * 2);
    const ctx: AdapterContext = { fetchImpl: depsIn.fetchImpl ?? fetch, signal: t.signal, nowMs, env: depsIn.env ?? process.env };
    try {
      const [economy, bonds] = await Promise.all([
        applyAdapters(base.economy, depsIn.adapters?.economy ?? [worldBankAdapter], ctx),
        applyAdapters(base.bonds.rows, depsIn.adapters?.bonds ?? [fredAdapter], ctx),
      ]);
      const sources = { ...base.sources, economy: economy.source, bonds: bonds.source };
      return { ...base, sources, status: macroStatus(sources), economy: economy.data, bonds: { ...base.bonds, rows: bonds.data } } satisfies MacroResponse;
    } finally {
      t.done();
    }
  });
  // Semua cadangan → cache lebih pendek supaya feed yang pulih cepat terpakai.
  if (res.status === "mock") cache.set("macro", res, MACRO_FALLBACK_TTL_MS);
  return res;
}
