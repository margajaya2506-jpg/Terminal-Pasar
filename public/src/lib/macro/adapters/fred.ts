import type { BondTenor, BondYieldRow, YieldPoint } from "@/data/macroTypes";
import { buildBondRow, valueAt } from "@/lib/macro/bonds";
import { getJson } from "@/lib/market/http";
import type { MacroAdapter } from "./types";

/** Seri FRED untuk US Treasury constant maturity. */
export const FRED_SERIES: Record<BondTenor, string> = { "10Y": "DGS10", "5Y": "DGS5", "1Y": "DGS1" };

type FredBody = { observations?: { date: string; value: string }[] };

export function fredUrl(series: string, apiKey: string, startDate: string) {
  const q = new URLSearchParams({ series_id: series, api_key: apiKey, file_type: "json", observation_start: startDate });
  return `https://api.stlouisfed.org/fred/series/observations?${q.toString()}`;
}

/** Observasi FRED → seri (nilai "." = hari libur, dibuang). */
export function parseFred(body: FredBody): YieldPoint[] {
  return (body.observations ?? [])
    .map((o) => ({ time: Date.parse(`${o.date}T00:00:00Z`) / 1000, value: Number(o.value) }))
    .filter((p) => Number.isFinite(p.time) && Number.isFinite(p.value))
    .sort((a, b) => a.time - b.time);
}

/** Yield US 10Y/5Y/1Y dari FRED; aktif hanya bila FRED_API_KEY diisi. Negara lain tetap dataset. */
export const fredAdapter: MacroAdapter<BondYieldRow[]> = {
  id: "fred",
  async run(base, ctx) {
    const key = ctx.env.FRED_API_KEY;
    if (!key) return null;
    const start = new Date(ctx.nowMs - 380 * 86_400_000).toISOString().slice(0, 10);
    const sixMonthsAgo = ctx.nowMs / 1000 - 183 * 86_400;
    const replaced = await Promise.all(
      (Object.keys(FRED_SERIES) as BondTenor[]).map(async (tenor) => {
        const full = parseFred(await getJson<FredBody>(ctx.fetchImpl, fredUrl(FRED_SERIES[tenor], key, start), ctx.signal));
        if (full.length < 30) throw new Error(`FRED ${FRED_SERIES[tenor]}: data terlalu sedikit`);
        const last = full[full.length - 1];
        const yearAgo = valueAt(full, last.time - 365 * 86_400);
        return buildBondRow("US", tenor, full.filter((p) => p.time >= sixMonthsAgo), yearAgo);
      }),
    );
    return base.map((r) => (r.country === "US" ? (replaced.find((x) => x.tenor === r.tenor) ?? r) : r));
  },
};
