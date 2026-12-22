import type { CalendarCountry, EconomicEvent, EventImpact, Verdict } from "@/data/macroTypes";

/** Ambang verdict & KPI Consensus Accuracy. */
export const INLINE_TOLERANCE_PCT = 3;
export const WIDE_TOLERANCE_PCT = 10;

const DAY_MS = 86_400_000;

/** Senin 00:00 UTC dari minggu yang memuat `nowMs`. */
export function weekStartUtc(nowMs: number): number {
  const d = new Date(nowMs);
  const day = (d.getUTCDay() + 6) % 7; // Senin = 0
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - day * DAY_MS;
}

/** Surprise (%) = (actual − consensus) / |consensus| × 100. Null bila belum rilis atau consensus 0. */
export function surprisePct(actual: number | null, consensus: number | null): number | null {
  if (actual === null || consensus === null || consensus === 0) return null;
  return Math.round(((actual - consensus) / Math.abs(consensus)) * 1000) / 10;
}

/**
 * Verdict terhadap consensus: INLINE bila |surprise| ≤ 3%, selain itu BEAT (di atas consensus)
 * atau MISS (di bawah). `polarity = -1` untuk data yang "lebih rendah = lebih baik" (pengangguran, klaim).
 */
export function verdictOf(actual: number | null, consensus: number | null, polarity: 1 | -1 = 1): Verdict {
  if (actual === null || consensus === null) return "PENDING";
  const s = surprisePct(actual, consensus);
  if (s === null) {
    if (actual === consensus) return "INLINE";
    return (actual - consensus) * polarity > 0 ? "BEAT" : "MISS";
  }
  if (Math.abs(s) <= INLINE_TOLERANCE_PCT) return "INLINE";
  return s * polarity > 0 ? "BEAT" : "MISS";
}

export interface ConsensusKpis {
  /** Event yang punya actual & consensus. */
  scored: number;
  /** Event dengan surprise terukur (consensus ≠ 0). */
  measured: number;
  inlineAccuracyPct: number | null;
  within10Pct: number | null;
  beat: number;
  inline: number;
  miss: number;
  avgAbsSurprisePct: number | null;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/** 4 KPI Consensus Accuracy, dihitung dari event yang sudah rilis (actual & consensus terisi). */
export function consensusKpis(events: readonly EconomicEvent[]): ConsensusKpis {
  const scored = events.filter((e) => e.actual !== null && e.consensus !== null);
  const measured = scored.map((e) => surprisePct(e.actual, e.consensus)).filter((s): s is number => s !== null);
  const share = (n: number) => (measured.length ? round1((n / measured.length) * 100) : null);
  return {
    scored: scored.length,
    measured: measured.length,
    inlineAccuracyPct: share(measured.filter((s) => Math.abs(s) <= INLINE_TOLERANCE_PCT).length),
    within10Pct: share(measured.filter((s) => Math.abs(s) <= WIDE_TOLERANCE_PCT).length),
    beat: scored.filter((e) => e.verdict === "BEAT").length,
    inline: scored.filter((e) => e.verdict === "INLINE").length,
    miss: scored.filter((e) => e.verdict === "MISS").length,
    avgAbsSurprisePct: measured.length ? round1(measured.reduce((a, s) => a + Math.abs(s), 0) / measured.length) : null,
  };
}

export type CountryFilter = "ALL" | CalendarCountry;
export type ImpactFilter = "ALL" | EventImpact;

export function filterEvents(events: readonly EconomicEvent[], country: CountryFilter, impact: ImpactFilter): EconomicEvent[] {
  return events
    .filter((e) => (country === "ALL" || e.country === country) && (impact === "ALL" || e.impact === impact))
    .sort((a, b) => a.utcTime.localeCompare(b.utcTime));
}
