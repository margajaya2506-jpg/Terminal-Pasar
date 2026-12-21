import { describe, expect, it } from "vitest";
import type { EconomicEvent } from "@/data/macroTypes";
import { consensusKpis, filterEvents, surprisePct, verdictOf, weekStartUtc } from "../calendar";

const ev = (id: string, actual: number | null, consensus: number | null, extra: Partial<EconomicEvent> = {}, polarity: 1 | -1 = 1): EconomicEvent => ({
  id,
  utcTime: extra.utcTime ?? "2026-12-21T10:00:00.000Z",
  country: extra.country ?? "US",
  event: id,
  impact: extra.impact ?? "HIGH",
  unit: "%",
  previous: null,
  consensus,
  actual,
  surprisePct: surprisePct(actual, consensus),
  verdict: verdictOf(actual, consensus, polarity),
});

describe("surprise & verdict", () => {
  it("surprise = (actual − consensus) / |consensus| × 100, dibulatkan 0.1", () => {
    expect(surprisePct(2.2, 2.1)).toBe(4.8);
    expect(surprisePct(64, 50)).toBe(28);
    expect(surprisePct(-1.4, -1.0)).toBe(-40);
    expect(surprisePct(null, 2)).toBeNull();
    expect(surprisePct(1, 0)).toBeNull();
  });

  it("INLINE bila |surprise| ≤ 3%, BEAT/MISS di luar itu", () => {
    expect(verdictOf(2.72, 2.75)).toBe("INLINE"); // −1.1%
    expect(verdictOf(103, 100)).toBe("INLINE"); // tepat 3%
    expect(verdictOf(103.1, 100)).toBe("BEAT");
    expect(verdictOf(96, 100)).toBe("MISS");
    expect(verdictOf(null, 100)).toBe("PENDING");
    expect(verdictOf(5, null)).toBe("PENDING");
  });

  it("polarity −1 (pengangguran/klaim): angka lebih tinggi = MISS", () => {
    expect(verdictOf(240, 220, -1)).toBe("MISS");
    expect(verdictOf(200, 220, -1)).toBe("BEAT");
    expect(verdictOf(224, 220, -1)).toBe("INLINE");
  });

  it("consensus 0 memakai tanda selisih", () => {
    expect(verdictOf(0.2, 0)).toBe("BEAT");
    expect(verdictOf(-0.2, 0)).toBe("MISS");
    expect(verdictOf(0, 0)).toBe("INLINE");
  });
});

describe("4 KPI Consensus Accuracy", () => {
  // surprise: −1.1, +4.8, +28, −150, 0, +2.2 (polarity −1 → INLINE), pending, consensus 0 (tanpa surprise)
  const events = [
    ev("a", 2.72, 2.75),
    ev("b", 2.2, 2.1),
    ev("c", 64, 50),
    ev("d", -0.2, 0.4),
    ev("e", 0.1, 0.1),
    ev("f", 4.6, 4.5, {}, -1),
    ev("g", null, 3.0),
    ev("h", 0.3, 0),
  ];
  const k = consensusKpis(events);

  it("menghitung hanya event rilis; consensus 0 masuk verdict tapi tidak ke persentase", () => {
    expect(k.scored).toBe(7);
    expect(k.measured).toBe(6);
  });

  it("Inline accuracy ±3% = 3 dari 6", () => {
    expect(k.inlineAccuracyPct).toBe(50);
  });

  it("Within ±10% = 4 dari 6", () => {
    expect(k.within10Pct).toBe(66.7);
  });

  it("Beat / Inline / Miss", () => {
    expect([k.beat, k.inline, k.miss]).toEqual([3, 3, 1]);
  });

  it("Avg |Surprise| = rata-rata absolut", () => {
    expect(k.avgAbsSurprisePct).toBe(Math.round(((1.1 + 4.8 + 28 + 150 + 0 + 2.2) / 6) * 10) / 10);
  });

  it("tanpa event rilis → null dan nol", () => {
    expect(consensusKpis([ev("x", null, 1)])).toEqual({
      scored: 0,
      measured: 0,
      inlineAccuracyPct: null,
      within10Pct: null,
      beat: 0,
      inline: 0,
      miss: 0,
      avgAbsSurprisePct: null,
    });
  });
});

describe("filter & minggu", () => {
  it("filter negara & dampak, urut waktu", () => {
    const list = [
      ev("2", 1, 1, { country: "US", impact: "LOW", utcTime: "2026-12-22T10:00:00Z" }),
      ev("1", 1, 1, { country: "US", impact: "HIGH", utcTime: "2026-12-21T10:00:00Z" }),
      ev("3", 1, 1, { country: "ID", impact: "HIGH", utcTime: "2026-12-20T10:00:00Z" }),
    ];
    expect(filterEvents(list, "ALL", "ALL").map((e) => e.id)).toEqual(["3", "1", "2"]);
    expect(filterEvents(list, "US", "ALL").map((e) => e.id)).toEqual(["1", "2"]);
    expect(filterEvents(list, "ALL", "HIGH").map((e) => e.id)).toEqual(["3", "1"]);
    expect(filterEvents(list, "ID", "LOW")).toEqual([]);
  });

  it("weekStartUtc = Senin 00:00 UTC", () => {
    const mon = Date.UTC(2026, 11, 21);
    expect(weekStartUtc(Date.UTC(2026, 11, 21, 11, 12))).toBe(mon);
    expect(weekStartUtc(Date.UTC(2026, 11, 27, 23, 59))).toBe(mon); // Minggu
    expect(weekStartUtc(Date.UTC(2026, 11, 28, 0, 0))).toBe(mon + 7 * 86_400_000);
  });
});
