import { describe, expect, it } from "vitest";
import { CHART_STORE_VERSION, DEFAULT_CYCLE_LAYERS, DEFAULT_SMC_LAYERS, migrateChartState, useChartStore } from "../useChartStore";

/** Field yang ditambahkan migrasi v3 (v1.5) ke setiap state lama. */
const SMC_V3 = { smcEnabled: false, smcLayers: { structure: true, fvg: true, ob: true, pd: true } };

describe("cycleLayers v1.4 (Moon)", () => {
  it("default: Moon mati, layer v1.3 tetap aktif (versi store kini 3 sejak v1.5)", () => {
    expect(DEFAULT_CYCLE_LAYERS).toEqual({ dcl: true, wcl: true, fourYear: true, moon: false });
    expect(DEFAULT_CYCLE_LAYERS.moon).toBe(false);
    expect(CHART_STORE_VERSION).toBe(3);
  });

  it("migrasi v1 → v2 menambahkan moon: false tanpa mengubah pilihan layer lain", () => {
    expect(migrateChartState({ cycleLayers: { dcl: false, wcl: true, fourYear: false }, cycleMapEnabled: true }, 1)).toEqual({
      cycleLayers: { dcl: false, wcl: true, fourYear: false, moon: false },
      cycleMapEnabled: true,
      ...SMC_V3,
    });
    // v0 → v2: favorit DSS dan moon sekaligus
    expect(migrateChartState({ favoriteIndicators: ["rsi14"], cycleLayers: { dcl: true, wcl: false, fourYear: true } }, 0)).toEqual({
      favoriteIndicators: ["rsi14", "dss"],
      cycleLayers: { dcl: true, wcl: false, fourYear: true, moon: false },
      ...SMC_V3,
    });
    // sudah punya moon atau sudah v2: tidak diubah
    expect(migrateChartState({ cycleLayers: { dcl: true, wcl: true, fourYear: true, moon: true } }, 1)).toEqual({ cycleLayers: { dcl: true, wcl: true, fourYear: true, moon: true }, ...SMC_V3 });
    expect(migrateChartState({ cycleLayers: { dcl: true, wcl: true, fourYear: true } }, 2)).toEqual({ cycleLayers: { dcl: true, wcl: true, fourYear: true }, ...SMC_V3 });
    // tanpa cycleLayers: tidak ditambahkan
    expect(migrateChartState({ coneEnabled: true }, 1)).toEqual({ coneEnabled: true, ...SMC_V3 });
  });

  it("menyalakan Cycles: Moon tetap opt-in; chip Moon bisa dinyalakan", () => {
    useChartStore.setState({ cycleMapEnabled: false, cycleLayers: { dcl: false, wcl: false, fourYear: false, moon: true } });
    useChartStore.getState().toggleCycleMap();
    expect(useChartStore.getState().cycleLayers).toEqual(DEFAULT_CYCLE_LAYERS);
    useChartStore.getState().toggleCycleLayer("moon");
    expect(useChartStore.getState().cycleLayers.moon).toBe(true);
    expect(useChartStore.getState().cycleLayers.dcl).toBe(true);
  });
});

describe("SMC Structure Lab v1.5 (store v3)", () => {
  it("default: SMC mati, semua layer SMC aktif; versi store 3", () => {
    expect(CHART_STORE_VERSION).toBe(3);
    expect(DEFAULT_SMC_LAYERS).toEqual({ structure: true, fvg: true, ob: true, pd: true });
  });

  it("migrasi v2 → v3 menambahkan smcEnabled: false + DEFAULT_SMC_LAYERS tanpa merusak state lama", () => {
    const v2 = {
      activeIndicators: ["rsi14", "dss"],
      favoriteIndicators: ["rsi14", "dss"],
      cycleMapEnabled: true,
      cycleLayers: { dcl: false, wcl: true, fourYear: true, moon: true },
      coneEnabled: true,
      lockedSetups: { "IDX:BBCA:1D": { lockedAt: 1 } },
    };
    const out = migrateChartState(v2, 2) as Record<string, unknown>;
    expect(out).toEqual({ ...v2, smcEnabled: false, smcLayers: DEFAULT_SMC_LAYERS });
    expect(out.smcLayers).not.toBe(DEFAULT_SMC_LAYERS); // salinan, bukan referensi bersama
    expect(v2).not.toHaveProperty("smcEnabled"); // input tidak dimutasi
  });

  it("field SMC yang sudah ada dipertahankan; state v3 tidak diubah", () => {
    const custom = { smcEnabled: true, smcLayers: { structure: false, fvg: true, ob: false, pd: true } };
    expect(migrateChartState({ coneEnabled: false, ...custom }, 2)).toEqual({ coneEnabled: false, ...custom });
    expect(migrateChartState({ coneEnabled: false }, 3)).toEqual({ coneEnabled: false });
  });

  it("toggleSmc menyalakan SMC dan mengembalikan semua layer; toggleSmcLayer/setSmcEnabled bekerja", () => {
    useChartStore.setState({ smcEnabled: false, smcLayers: { structure: false, fvg: false, ob: true, pd: false } });
    useChartStore.getState().toggleSmc();
    expect(useChartStore.getState().smcEnabled).toBe(true);
    expect(useChartStore.getState().smcLayers).toEqual(DEFAULT_SMC_LAYERS);
    useChartStore.getState().toggleSmcLayer("fvg");
    expect(useChartStore.getState().smcLayers).toEqual({ structure: true, fvg: false, ob: true, pd: true });
    useChartStore.getState().toggleSmc();
    expect(useChartStore.getState().smcEnabled).toBe(false);
    expect(useChartStore.getState().smcLayers.fvg).toBe(false); // mematikan tidak mereset layer
    useChartStore.getState().setSmcEnabled(true);
    expect(useChartStore.getState()).toMatchObject({ smcEnabled: true, smcLayers: DEFAULT_SMC_LAYERS });
    useChartStore.getState().setSmcEnabled(false);
    expect(useChartStore.getState().smcEnabled).toBe(false);
  });
});
