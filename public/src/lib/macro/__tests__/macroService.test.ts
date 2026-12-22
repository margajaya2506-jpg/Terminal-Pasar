import { describe, expect, it } from "vitest";
import { fallbackEconomicCalendar, fallbackEarnings, fallbackIpos, reportingPeriod } from "@/data/macroData";
import type { MacroResponse } from "@/data/macroTypes";
import { buildFallbackMacro, getMacro, macroStatus } from "@/lib/market/macroService";
import { TTLCache } from "@/lib/market/ttlCache";
import { fredAdapter, parseFred } from "../adapters/fred";
import { parseWorldBank, worldBankUrl } from "../adapters/worldBank";

const NOW = Date.UTC(2026, 11, 21, 11, 12); // Senin

describe("dataset cadangan", () => {
  const m = buildFallbackMacro(NOW);

  it("lengkap & berstatus mock", () => {
    expect(m.status).toBe("mock");
    expect(Object.values(m.sources).every((s) => s === "fallback")).toBe(true);
    expect(m.bonds.countries).toHaveLength(12);
    expect(new Set(m.economy.map((r) => r.continent))).toEqual(new Set(["Asia-Pacific", "Europe", "Americas", "Middle East & Africa"]));
    expect(m.earnings.length).toBeGreaterThan(10);
    expect(new Set(m.ipos.map((i) => i.status))).toEqual(new Set(["Upcoming", "Priced", "Filed"]));
  });

  it("kalender ekonomi: minggu lalu sudah rilis semua, minggu depan belum, minggu ini sebagian", () => {
    const cal = fallbackEconomicCalendar(NOW);
    const withNumbers = (list: typeof cal.lastWeek) => list.filter((e) => e.consensus !== null);
    expect(withNumbers(cal.lastWeek).every((e) => e.actual !== null && e.verdict !== "PENDING")).toBe(true);
    expect(cal.nextWeek.every((e) => e.actual === null && e.verdict === "PENDING")).toBe(true);
    const released = cal.thisWeek.filter((e) => e.actual !== null);
    expect(released.length).toBeGreaterThan(0);
    expect(released.length).toBeLessThan(cal.thisWeek.length);
    expect(released.every((e) => Date.parse(e.utcTime) <= NOW)).toBe(true);
    expect(cal.thisWeek.every((e) => e.utcTime >= "2026-12-21" && e.utcTime < "2026-12-28")).toBe(true);
  });

  it("earnings: actual hanya untuk tanggal yang sudah lewat; IPO Filed tanpa tanggal", () => {
    const e = fallbackEarnings(NOW);
    expect(e.filter((x) => x.epsActual !== null).every((x) => x.date <= "2026-12-21")).toBe(true);
    expect(e.filter((x) => x.date > "2026-12-21").every((x) => x.epsActual === null && x.surprisePct === null)).toBe(true);
    expect(fallbackIpos(NOW).filter((i) => i.status === "Filed").every((i) => i.date === null)).toBe(true);
    expect(fallbackIpos(NOW).filter((i) => i.status !== "Priced").every((i) => i.priceFinal === null)).toBe(true);
  });

  it("periode laporan", () => {
    expect(reportingPeriod(Date.UTC(2026, 11, 22))).toBe("Q3 2026");
    expect(reportingPeriod(Date.UTC(2027, 0, 25))).toBe("Q4 2026");
  });
});

describe("status gabungan", () => {
  it("mock / partial / live", () => {
    const f = { bonds: "fallback", economy: "fallback", earnings: "fallback", ipo: "fallback", economicCalendar: "fallback" };
    expect(macroStatus(f)).toBe("mock");
    expect(macroStatus({ ...f, economy: "worldbank" })).toBe("partial");
    expect(macroStatus({ bonds: "fred", economy: "worldbank", earnings: "x", ipo: "x", economicCalendar: "x" })).toBe("live");
  });
});

describe("getMacro", () => {
  const blocked = async () => new Response("blocked", { status: 403 });

  it("host diblokir → dataset cadangan, cache singkat 2 menit", async () => {
    let now = NOW;
    let calls = 0;
    const cache = new TTLCache<MacroResponse>(() => now);
    const deps = { fetchImpl: async () => (calls++, blocked()), now: () => now, cache, env: {} };
    const a = await getMacro(deps);
    expect(a.status).toBe("mock");
    expect(calls).toBe(2); // World Bank GDP + CPI; FRED nonaktif tanpa API key
    now += 60_000;
    expect(await getMacro(deps)).toBe(a);
    now += 2 * 60_000;
    const b = await getMacro(deps);
    expect(b).not.toBe(a);
  });

  it("World Bank tersedia → economy live, status partial, cache 15 menit", async () => {
    let now = NOW;
    const cache = new TTLCache<MacroResponse>(() => now);
    const fetchImpl = async (url: string) => {
      const gdp = url.includes("NY.GDP");
      return new Response(
        JSON.stringify([
          { page: 1 },
          [
            { country: { id: "ID", value: "Indonesia" }, countryiso3code: "IDN", date: "2025", value: gdp ? 5.03 : 1.57 },
            { country: { id: "XC", value: "Euro area" }, countryiso3code: "EMU", date: "2025", value: gdp ? 0.94 : 2.36 },
          ],
        ]),
        { status: 200 },
      );
    };
    const res = await getMacro({ fetchImpl, now: () => now, cache, env: {} });
    expect(res.status).toBe("partial");
    expect(res.sources.economy).toBe("worldbank");
    expect(res.economy.find((r) => r.countryCode === "ID")).toMatchObject({ gdpYoY: 5, cpiYoY: 1.6, policyRate: 4.75 });
    expect(res.economy.find((r) => r.countryCode === "EU")).toMatchObject({ gdpYoY: 0.9, cpiYoY: 2.4 });
    now += 14 * 60_000;
    expect(await getMacro({ fetchImpl, now: () => now, cache, env: {} })).toBe(res);
  });
});

describe("adapter", () => {
  it("World Bank URL & parsing (EMU → EU, nilai null dibuang)", () => {
    expect(worldBankUrl(["US", "EU", "ID"], "FP.CPI.TOTL.ZG")).toBe(
      "https://api.worldbank.org/v2/country/US;EMU;ID/indicator/FP.CPI.TOTL.ZG?format=json&mrnev=1&per_page=500",
    );
    expect(parseWorldBank([{}, [{ country: { id: "US" }, countryiso3code: "USA", date: "2025", value: 2.94 }, { country: { id: "JP" }, countryiso3code: "JPN", date: "2025", value: null }]])).toEqual({ US: 2.9 });
    expect(parseWorldBank({ message: "error" })).toEqual({});
  });

  it("FRED: nonaktif tanpa API key; dengan key mengganti baris US", async () => {
    const base = buildFallbackMacro(NOW).bonds.rows;
    const ctx = { fetchImpl: async () => new Response("{}"), signal: new AbortController().signal, nowMs: NOW, env: {} };
    expect(await fredAdapter.run(base, ctx)).toBeNull();

    const obs = Array.from({ length: 380 }, (_, i) => {
      const d = new Date(NOW - (379 - i) * 86_400_000).toISOString().slice(0, 10);
      return { date: d, value: i % 7 === 6 ? "." : (4 + i / 1000).toFixed(3) };
    });
    const fetchImpl = async (url: string) => {
      expect(url).toContain("api_key=KEY");
      return new Response(JSON.stringify({ observations: obs }), { status: 200 });
    };
    const out = (await fredAdapter.run(base, { ...ctx, fetchImpl, env: { FRED_API_KEY: "KEY" } }))!;
    const us10 = out.find((r) => r.country === "US" && r.tenor === "10Y")!;
    expect(us10.yield).toBeCloseTo(4.379, 3);
    expect(us10.history.every((p) => Number.isFinite(p.value))).toBe(true);
    expect(out.filter((r) => r.country !== "US")).toEqual(base.filter((r) => r.country !== "US"));
    expect(parseFred({ observations: [{ date: "2026-01-02", value: "." }, { date: "2026-01-01", value: "4.1" }] })).toEqual([
      { time: Date.UTC(2026, 0, 1) / 1000, value: 4.1 },
    ]);
  });
});
