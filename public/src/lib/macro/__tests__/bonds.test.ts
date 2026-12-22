import { describe, expect, it } from "vitest";
import { fallbackBondRows } from "@/data/macroData";
import { bondCountriesFor, buildBondRow, filterBondRows, relChangePct, sortBondRows, valueAt } from "../bonds";

const NOW = Date.UTC(2026, 11, 21, 11, 0);
const rows = fallbackBondRows(NOW);

describe("filter wilayah & tenor Bond Yields", () => {
  it("All 12 / Asia-Pac + US / Europe", () => {
    expect(bondCountriesFor("ALL")).toHaveLength(12);
    expect(bondCountriesFor("APAC_US")).toEqual(["US", "JP", "AU", "CN", "KR", "ID"]);
    expect(bondCountriesFor("EUROPE")).toEqual(["DE", "GB", "FR", "IT", "CH"]);
  });

  it("dataset punya 12 negara × 3 tenor", () => {
    expect(rows).toHaveLength(36);
  });

  it("filterBondRows hanya tenor terpilih dan negara di wilayah, urutan resmi", () => {
    const r5 = filterBondRows(rows, "5Y", "EUROPE");
    expect(r5.map((r) => r.country)).toEqual(["DE", "GB", "FR", "IT", "CH"]);
    expect(r5.every((r) => r.tenor === "5Y")).toBe(true);
    expect(filterBondRows(rows, "10Y", "ALL")).toHaveLength(12);
    expect(filterBondRows(rows, "1Y", "APAC_US").map((r) => r.country)).toEqual(["US", "JP", "AU", "CN", "KR", "ID"]);
  });

  it("level tenor sesuai anchor & seri ±6 bulan hari kerja", () => {
    const us10 = rows.find((r) => r.country === "US" && r.tenor === "10Y")!;
    expect(us10.yield).toBeCloseTo(4.15, 3);
    expect(us10.history.length).toBeGreaterThan(120);
    expect(us10.history.length).toBeLessThan(135);
    const days = us10.history.map((p) => new Date(p.time * 1000).getUTCDay());
    expect(days.every((d) => d >= 1 && d <= 5)).toBe(true);
    expect(us10.chg1yPct).toBeCloseTo(((4.15 - 4.4) / 4.4) * 100, 1);
  });

  it("CH 1Y mendekati nol → perubahan relatif null (bukan ±ribuan %)", () => {
    const ch1 = rows.find((r) => r.country === "CH" && r.tenor === "1Y")!;
    expect(ch1.chg1yPct).toBeCloseTo(((0.04 - 0.35) / 0.35) * 100, 1);
    expect(relChangePct(0.3, 0.02)).toBeNull();
    expect(relChangePct(4.2, 4)).toBe(5);
  });
});

describe("baris & sorting", () => {
  const day = 86_400;
  const t0 = Date.UTC(2026, 5, 1) / 1000;
  const hist = Array.from({ length: 120 }, (_, i) => ({ time: t0 + i * day, value: 4 + i * 0.01 }));

  it("1D dalam bps, 1M & 3M dari seri", () => {
    const r = buildBondRow("US", "10Y", hist, 4.5);
    expect(r.yield).toBeCloseTo(5.19, 5);
    expect(r.chg1dBps).toBe(1);
    expect(r.chg1mPct).toBeCloseTo(((5.19 - valueAt(hist, hist[119].time - 30 * day)!) / valueAt(hist, hist[119].time - 30 * day)!) * 100, 2);
    expect(r.chg3mPct).toBeCloseTo(((5.19 - 4.28) / 4.28) * 100, 1);
    expect(r.chg1yPct).toBeCloseTo(((5.19 - 4.5) / 4.5) * 100, 2);
  });

  it("sort yield desc, region/country asc, null di bawah", () => {
    const list = filterBondRows(rows, "10Y", "ALL");
    const desc = sortBondRows(list, "yield", "desc");
    expect(desc[0].country).toBe("ID");
    expect(desc.at(-1)!.country).toBe("CH");
    expect(sortBondRows(list, "country", "asc")[0].country).toBe("AU");
    const withNull = [{ ...list[0], chg1mPct: null }, ...list.slice(1)];
    expect(sortBondRows(withNull, "chg1mPct", "asc").at(-1)!.chg1mPct).toBeNull();
    expect(sortBondRows(withNull, "chg1mPct", "desc").at(-1)!.chg1mPct).toBeNull();
  });
});
