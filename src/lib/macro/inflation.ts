/** Skala warna choropleth inflasi (CPI YoY). */
export type InflationBucketId = "lt2" | "2to3.5" | "3.5to5.5" | "5.5to10" | "gte10" | "nodata";

export interface InflationBucket {
  id: InflationBucketId;
  label: string;
  /** Batas bawah inklusif, batas atas eksklusif (%). */
  min: number;
  max: number;
  /** Variabel CSS warna (didefinisikan untuk tema gelap & terang di globals.css). */
  color: string;
}

export const INFLATION_BUCKETS: InflationBucket[] = [
  { id: "lt2", label: "<2.0%", min: -Infinity, max: 2, color: "var(--infl-1)" },
  { id: "2to3.5", label: "2.0–3.5%", min: 2, max: 3.5, color: "var(--infl-2)" },
  { id: "3.5to5.5", label: "3.5–5.5%", min: 3.5, max: 5.5, color: "var(--infl-3)" },
  { id: "5.5to10", label: "5.5–10%", min: 5.5, max: 10, color: "var(--infl-4)" },
  { id: "gte10", label: "≥10%", min: 10, max: Infinity, color: "var(--infl-5)" },
  { id: "nodata", label: "No Data", min: NaN, max: NaN, color: "var(--infl-none)" },
];

const NO_DATA = INFLATION_BUCKETS[INFLATION_BUCKETS.length - 1];

/** Kelompok warna untuk CPI YoY; null/NaN → No Data. */
export function inflationBucket(cpi: number | null | undefined): InflationBucket {
  if (cpi === null || cpi === undefined || !Number.isFinite(cpi)) return NO_DATA;
  return INFLATION_BUCKETS.find((b) => cpi >= b.min && cpi < b.max) ?? NO_DATA;
}
