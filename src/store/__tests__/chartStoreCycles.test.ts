import { describe, expect, it } from "vitest";
import { CHART_STORE_VERSION, DEFAULT_CYCLE_LAYERS, migrateChartState, useChartStore } from "../useChartStore";

describe("cycleLayers v1.4 (Moon)", () => {
  it("default: Moon mati, layer v1.3 tetap aktif; versi store 2", () => {
    expect(DEFAULT_CYCLE_LAYERS).toEqual({ dcl: true, wcl: true, fourYear: true, moon: false });
    expect(DEFAULT_CYCLE_LAYERS.moon).toBe(false);
    expect(CHART_STORE_VERSION).toBe(2);
  });

  it("migrasi v1 → v2 menambahkan moon: false tanpa mengubah pilihan layer lain", () => {
    expect(migrateChartState({ cycleLayers: { dcl: false, wcl: true, fourYear: false }, cycleMapEnabled: true }, 1)).toEqual({
      cycleLayers: { dcl: false, wcl: true, fourYear: false, moon: false },
      cycleMapEnabled: true,
    });
    // v0 → v2: favorit DSS dan moon sekaligus
    expect(migrateChartState({ favoriteIndicators: ["rsi14"], cycleLayers: { dcl: true, wcl: false, fourYear: true } }, 0)).toEqual({
      favoriteIndicators: ["rsi14", "dss"],
      cycleLayers: { dcl: true, wcl: false, fourYear: true, moon: false },
    });
    // sudah punya moon atau sudah v2: tidak diubah
    expect(migrateChartState({ cycleLayers: { dcl: true, wcl: true, fourYear: true, moon: true } }, 1)).toEqual({ cycleLayers: { dcl: true, wcl: true, fourYear: true, moon: true } });
    expect(migrateChartState({ cycleLayers: { dcl: true, wcl: true, fourYear: true } }, 2)).toEqual({ cycleLayers: { dcl: true, wcl: true, fourYear: true } });
    // tanpa cycleLayers: tidak ditambahkan
    expect(migrateChartState({ coneEnabled: true }, 1)).toEqual({ coneEnabled: true });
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
