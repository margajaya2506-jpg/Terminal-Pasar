import { MARKET_STATS, assetKey, getQuantProfile, type Asset, type QuantGrade } from "@/data/mockMarketData";

/* ------------------------------------------------------------------ */
/* Turunan per aset                                                    */
/* ------------------------------------------------------------------ */

/** Sektor utama: bagian sebelum " · " (mis. "Financials · Banks" → "Financials"). */
export function sectorGroup(sector: string) {
  return sector.split(" · ")[0].trim();
}

/** Daftar sektor unik (urut abjad). */
export function getSectors(assets: readonly Asset[]) {
  return [...new Set(assets.map((a) => sectorGroup(a.sector)))].sort((a, b) => a.localeCompare(b));
}

/** Nilai transaksi ≈ harga × volume (dalam mata uang kuotasi). */
export function tradedValue(a: Pick<Asset, "last" | "volume">) {
  return a.last * a.volume;
}

/** Volume relatif terhadap rata-rata 20 hari. `null` jika tidak ada data volume. */
export function relVolume(a: Asset) {
  const avg = MARKET_STATS[assetKey(a.market, a.symbol)]?.avgVolume20 ?? 0;
  return avg > 0 && a.volume > 0 ? a.volume / avg : null;
}

/** Jarak (%) di bawah high 52 minggu; 0 = sedang di/atas high. */
export function pctBelow52wHigh(a: Asset) {
  const high = MARKET_STATS[assetKey(a.market, a.symbol)]?.high52w;
  if (!high || high <= 0) return null;
  return Math.max(0, ((high - a.last) / high) * 100);
}

const GRADE_RANK: Record<QuantGrade, number> = { "A+": 8, A: 7, "A-": 6, "B+": 5, B: 4, "B-": 3, "C+": 2, C: 1 };

export interface ScreenerRow extends Asset {
  key: string;
  sectorGroup: string;
  value: number;
  relVol: number | null;
  pattern: string | null;
  bias: "LONG" | "SHORT" | null;
  grade: QuantGrade | null;
  gradeRank: number;
  mlWinProb: number | null;
  score: number | null;
  quartile: 1 | 2 | 3 | 4 | null;
}

export function toScreenerRow(a: Asset): ScreenerRow {
  const key = assetKey(a.market, a.symbol);
  const p = getQuantProfile(key, a.last);
  return {
    ...a,
    key,
    sectorGroup: sectorGroup(a.sector),
    value: tradedValue(a),
    relVol: relVolume(a),
    pattern: p?.pattern.code ?? null,
    bias: p?.bias ?? null,
    grade: p?.pattern.grade ?? null,
    gradeRank: p ? GRADE_RANK[p.pattern.grade] : 0,
    mlWinProb: p?.mlWinProb ?? null,
    score: p?.stats.score ?? null,
    quartile: p?.stats.quartile ?? null,
  };
}

/* ------------------------------------------------------------------ */
/* Filter & sort                                                       */
/* ------------------------------------------------------------------ */

export const ALL_SECTORS = "ALL";

export interface ScreenerFilter {
  sector?: string;
  query?: string;
}

/** Filter sektor + pencarian (simbol, nama, sektor; tidak peka huruf besar/kecil). */
export function filterRows<T extends Pick<ScreenerRow, "symbol" | "name" | "sector" | "sectorGroup">>(
  rows: readonly T[],
  { sector = ALL_SECTORS, query = "" }: ScreenerFilter,
): T[] {
  const q = query.trim().toUpperCase();
  return rows.filter((r) => {
    if (sector !== ALL_SECTORS && r.sectorGroup !== sector) return false;
    if (!q) return true;
    return r.symbol.toUpperCase().includes(q) || r.name.toUpperCase().includes(q) || r.sector.toUpperCase().includes(q);
  });
}

export type ScreenerSortKey = "symbol" | "last" | "changePct" | "value" | "relVol" | "setup" | "ml" | "score";
export type SortDir = 1 | -1;

function sortValue(r: ScreenerRow, key: ScreenerSortKey): number | string | null {
  switch (key) {
    case "symbol": return r.symbol;
    case "last": return r.last;
    case "changePct": return r.changePct;
    case "value": return r.value > 0 ? r.value : null;
    case "relVol": return r.relVol;
    case "setup": return r.gradeRank || null;
    case "ml": return r.mlWinProb;
    case "score": return r.score;
  }
}

/** Sort stabil; nilai kosong (null) selalu di bawah, apa pun arahnya. */
export function sortRows<T extends ScreenerRow>(rows: readonly T[], key: ScreenerSortKey, dir: SortDir): T[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((x, y) => {
      const a = sortValue(x.r, key);
      const b = sortValue(y.r, key);
      if (a === null && b === null) return x.i - y.i;
      if (a === null) return 1;
      if (b === null) return -1;
      const cmp = typeof a === "string" && typeof b === "string" ? a.localeCompare(b) : (a as number) - (b as number);
      if (cmp === 0 && key === "setup") return ((y.r.score ?? 0) - (x.r.score ?? 0)) || x.i - y.i;
      return cmp === 0 ? x.i - y.i : cmp * dir;
    })
    .map(({ r }) => r);
}

/** Arah awal saat kolom pertama kali diklik. */
export function defaultSortDir(key: ScreenerSortKey): SortDir {
  return key === "symbol" ? 1 : -1;
}
