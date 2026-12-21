import type { EconomyRow } from "@/data/macroTypes";
import { getJson } from "@/lib/market/http";
import type { MacroAdapter } from "./types";

/** Indikator World Bank (tahunan, nilai terbaru yang tidak kosong). */
export const WB_INDICATORS = { gdpYoY: "NY.GDP.MKTP.KD.ZG", cpiYoY: "FP.CPI.TOTL.ZG" } as const;

/** Kode World Bank untuk agregat kawasan euro. */
const WB_CODE: Record<string, string> = { EU: "EMU" };

type WbRow = { country: { id: string; value: string }; countryiso3code: string; date: string; value: number | null };

export function worldBankUrl(codes: string[], indicator: string) {
  const list = codes.map((c) => WB_CODE[c] ?? c).join(";");
  return `https://api.worldbank.org/v2/country/${list}/indicator/${indicator}?format=json&mrnev=1&per_page=500`;
}

/** Ubah respons World Bank menjadi peta kode alpha-2 → nilai. */
export function parseWorldBank(body: unknown): Record<string, number> {
  const rows = Array.isArray(body) && Array.isArray(body[1]) ? (body[1] as WbRow[]) : [];
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (r.value === null || !Number.isFinite(r.value)) continue;
    const code = r.countryiso3code === "EMU" ? "EU" : r.country?.id;
    if (code) out[code] = Math.round(r.value * 10) / 10;
  }
  return out;
}

/** GDP YoY & CPI YoY tahunan dari World Bank (tanpa API key). Yield & policy rate tetap dari dataset. */
export const worldBankAdapter: MacroAdapter<EconomyRow[]> = {
  id: "worldbank",
  async run(base, ctx) {
    const codes = base.map((r) => r.countryCode);
    const [gdp, cpi] = await Promise.all(
      [WB_INDICATORS.gdpYoY, WB_INDICATORS.cpiYoY].map(async (ind) => parseWorldBank(await getJson(ctx.fetchImpl, worldBankUrl(codes, ind), ctx.signal))),
    );
    if (Object.keys(gdp).length + Object.keys(cpi).length === 0) throw new Error("World Bank: respons kosong");
    return base.map((r) => ({ ...r, gdpYoY: gdp[r.countryCode] ?? r.gdpYoY, cpiYoY: cpi[r.countryCode] ?? r.cpiYoY }));
  },
};
