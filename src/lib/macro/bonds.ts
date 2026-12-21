import type { BondCountry, BondCountryCode, BondTenor, BondYieldRow, YieldPoint } from "@/data/macroTypes";

export const BOND_COUNTRIES: BondCountry[] = [
  { code: "US", name: "United States", region: "Americas", color: "#3b82f6" },
  { code: "DE", name: "Germany", region: "Europe", color: "#f59e0b" },
  { code: "JP", name: "Japan", region: "Asia-Pacific", color: "#ef4444" },
  { code: "GB", name: "United Kingdom", region: "Europe", color: "#a855f7" },
  { code: "FR", name: "France", region: "Europe", color: "#06b6d4" },
  { code: "IT", name: "Italy", region: "Europe", color: "#22c55e" },
  { code: "CA", name: "Canada", region: "Americas", color: "#f43f5e" },
  { code: "AU", name: "Australia", region: "Asia-Pacific", color: "#eab308" },
  { code: "CN", name: "China", region: "Asia-Pacific", color: "#dc2626" },
  { code: "KR", name: "South Korea", region: "Asia-Pacific", color: "#14b8a6" },
  { code: "CH", name: "Switzerland", region: "Europe", color: "#94a3b8" },
  { code: "ID", name: "Indonesia", region: "Asia-Pacific", color: "#fb923c" },
];

export const BOND_COUNTRY_MAP = Object.fromEntries(BOND_COUNTRIES.map((c) => [c.code, c])) as Record<BondCountryCode, BondCountry>;

export type BondRegionFilter = "ALL" | "APAC_US" | "EUROPE";
export const BOND_REGION_FILTERS: { id: BondRegionFilter; label: string }[] = [
  { id: "ALL", label: "All 12" },
  { id: "APAC_US", label: "Asia-Pac + US" },
  { id: "EUROPE", label: "Europe" },
];

export function bondCountriesFor(filter: BondRegionFilter): BondCountryCode[] {
  return BOND_COUNTRIES.filter((c) =>
    filter === "ALL" ? true : filter === "EUROPE" ? c.region === "Europe" : c.region === "Asia-Pacific" || c.code === "US",
  ).map((c) => c.code);
}

/** Baris untuk tenor & filter wilayah tertentu, urutan negara mengikuti daftar resmi. */
export function filterBondRows(rows: readonly BondYieldRow[], tenor: BondTenor, region: BondRegionFilter): BondYieldRow[] {
  const allowed = bondCountriesFor(region);
  return rows.filter((r) => r.tenor === tenor && allowed.includes(r.country)).sort((a, b) => allowed.indexOf(a.country) - allowed.indexOf(b.country));
}

/** Perubahan relatif (%) level yield; null bila basis |x| < 0.05 (mis. yield mendekati nol). */
export function relChangePct(now: number, base: number | null | undefined): number | null {
  if (base === null || base === undefined || Math.abs(base) < 0.05) return null;
  return Math.round(((now - base) / Math.abs(base)) * 10_000) / 100;
}

/** Nilai seri pada atau sebelum `time` (seri terurut naik). */
export function valueAt(series: readonly YieldPoint[], time: number): number | null {
  let v: number | null = null;
  for (const p of series) {
    if (p.time > time) break;
    v = p.value;
  }
  return v;
}

const DAY = 86_400;

/** Bangun baris dari seri harian; `yearAgo` dipakai untuk 1Y % karena seri hanya ±6 bulan. */
export function buildBondRow(country: BondCountryCode, tenor: BondTenor, history: YieldPoint[], yearAgo: number | null): BondYieldRow {
  const last = history[history.length - 1];
  const prev = history[history.length - 2] ?? last;
  return {
    country,
    tenor,
    yield: last.value,
    chg1dBps: Math.round((last.value - prev.value) * 100),
    chg1mPct: relChangePct(last.value, valueAt(history, last.time - 30 * DAY)),
    chg3mPct: relChangePct(last.value, valueAt(history, last.time - 91 * DAY)),
    chg1yPct: relChangePct(last.value, yearAgo),
    history,
  };
}

export type BondSortKey = "country" | "region" | "yield" | "chg1dBps" | "chg1mPct" | "chg3mPct" | "chg1yPct";

/** Sort stabil; nilai null selalu di bawah. */
export function sortBondRows(rows: readonly BondYieldRow[], key: BondSortKey, dir: "asc" | "desc"): BondYieldRow[] {
  const sign = dir === "asc" ? 1 : -1;
  const val = (r: BondYieldRow): string | number | null =>
    key === "country" ? BOND_COUNTRY_MAP[r.country].name : key === "region" ? BOND_COUNTRY_MAP[r.country].region : r[key];
  return [...rows].sort((a, b) => {
    const va = val(a);
    const vb = val(b);
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === "string" || typeof vb === "string") return String(va).localeCompare(String(vb)) * sign;
    return (va - vb) * sign;
  });
}
