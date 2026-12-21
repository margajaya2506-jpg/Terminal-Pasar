import { describe, expect, it } from "vitest";
import { FALLBACK_ECONOMY } from "@/data/macroData";
import { WORLD_COUNTRIES, WORLD_VIEWBOX } from "@/data/geo/worldMap";
import { INFLATION_BUCKETS, inflationBucket } from "../inflation";

describe("pemetaan warna skala inflasi", () => {
  it("6 rentang legenda sesuai spesifikasi", () => {
    expect(INFLATION_BUCKETS.map((b) => b.label)).toEqual(["<2.0%", "2.0–3.5%", "3.5–5.5%", "5.5–10%", "≥10%", "No Data"]);
    expect(new Set(INFLATION_BUCKETS.map((b) => b.color)).size).toBe(6);
  });

  it.each([
    [-0.5, "lt2"],
    [0, "lt2"],
    [1.99, "lt2"],
    [2.0, "2to3.5"],
    [3.49, "2to3.5"],
    [3.5, "3.5to5.5"],
    [5.49, "3.5to5.5"],
    [5.5, "5.5to10"],
    [9.99, "5.5to10"],
    [10, "gte10"],
    [45, "gte10"],
    [null, "nodata"],
    [undefined, "nodata"],
    [Number.NaN, "nodata"],
  ])("CPI %s → %s", (cpi, id) => {
    expect(inflationBucket(cpi as number | null).id).toBe(id);
  });
});

describe("peta offline", () => {
  it("geometri lokal: ±176 negara, id unik, viewBox tetap", () => {
    expect(WORLD_VIEWBOX).toEqual({ width: 1000, height: 394 });
    expect(WORLD_COUNTRIES.length).toBeGreaterThan(170);
    expect(new Set(WORLD_COUNTRIES.map((c) => c.id)).size).toBe(WORLD_COUNTRIES.length);
    expect(WORLD_COUNTRIES.find((c) => c.id === "360")?.name).toBe("Indonesia");
    expect(WORLD_COUNTRIES.some((c) => c.name === "Antarctica")).toBe(false);
  });

  it("setiap negara di dataset (kecuali agregat EU & negara kecil) punya bentuk di peta", () => {
    const ids = new Set(WORLD_COUNTRIES.map((c) => c.id));
    const missing = FALLBACK_ECONOMY.filter((r) => r.isoNumeric && !ids.has(r.isoNumeric)).map((r) => r.countryCode);
    expect(missing).toEqual(["SG"]); // terlalu kecil untuk skala 1:110m
  });
});
