"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { ChartInterval } from "@/data/types";
import type { AdaptiveSetup, MtfAlignment, SetupBias, SetupBiasOverride, SetupModeOverride } from "@/lib/quant/adaptiveSetup";
import { DEFAULT_FAVORITE_INDICATORS } from "@/lib/ta/catalog";

/** Auto Setup yang sedang tampil di Supercharts (dibaca Position Sizer di sidebar). */
export interface LiveSetup extends AdaptiveSetup {
  key: string;
  interval: ChartInterval;
  /** Status Multi-Timeframe (null bila HTF tidak ada / belum dimuat). */
  htf?: { interval: ChartInterval; bias: SetupBias | null; alignment: MtfAlignment | null } | null;
}

export const MAX_COMPARE = 3;
export const COMPARE_COLORS = ["#f59e0b", "#22d3ee", "#e879f9"] as const;

export interface CompareItem {
  key: string;
  hidden: boolean;
}

interface ChartState {
  activeIndicators: string[];
  hiddenIndicators: string[];
  favoriteIndicators: string[];
  compare: CompareItem[];
  logScale: boolean;
  autoScale: boolean;
  /** Fitur Kejora Quant di chart (dipakai toolbar, chip legend, dan modal Indicators). */
  coneEnabled: boolean;
  autoSetupEnabled: boolean;
  /** Gaya Auto Setup: AUTO mengikuti timeframe chart. */
  setupMode: SetupModeOverride;
  /** Arah Auto Setup: AUTO = bias lokal, LONG/SHORT = override manual. */
  setupBiasOverride: SetupBiasOverride;
  setSetupBiasOverride: (bias: SetupBiasOverride) => void;
  /** Tidak disimpan: level Auto Setup aktif dari timeframe chart. */
  liveSetup: LiveSetup | null;
  setSetupMode: (mode: SetupModeOverride) => void;
  setLiveSetup: (setup: LiveSetup | null) => void;

  toggleIndicator: (id: string) => void;
  removeIndicator: (id: string) => void;
  toggleIndicatorVisibility: (id: string) => void;
  toggleFavoriteIndicator: (id: string) => void;

  /** Tambah simbol pembanding (maks 3, tanpa duplikat). Mengembalikan false jika ditolak. */
  addCompare: (key: string) => boolean;
  removeCompare: (key: string) => void;
  toggleCompareVisibility: (key: string) => void;
  clearCompare: () => void;

  setLogScale: (v: boolean) => void;
  setAutoScale: (v: boolean) => void;
  resetScale: () => void;

  toggleFeature: (feature: ChartFeature) => void;
  setFeature: (feature: ChartFeature, on: boolean) => void;
}

export type ChartFeature = "cone" | "autoSetup";
const FEATURE_FIELD = { cone: "coneEnabled", autoSetup: "autoSetupEnabled" } as const;

/** Status on/off fitur chart dari state store. */
export const isFeatureOn = (s: Pick<ChartState, "coneEnabled" | "autoSetupEnabled">, f: ChartFeature) => s[FEATURE_FIELD[f]];

export const useChartStore = create<ChartState>()(
  persist(
    (set, get) => ({
      activeIndicators: [],
      hiddenIndicators: [],
      favoriteIndicators: DEFAULT_FAVORITE_INDICATORS,
      compare: [],
      logScale: false,
      autoScale: true,
      coneEnabled: false,
      autoSetupEnabled: false,
      setupMode: "AUTO",
      setupBiasOverride: "AUTO",
      setSetupBiasOverride: (setupBiasOverride) => set({ setupBiasOverride }),
      liveSetup: null,
      setSetupMode: (setupMode) => set({ setupMode }),
      setLiveSetup: (liveSetup) => set({ liveSetup }),

      toggleIndicator: (id) =>
        set((s) =>
          s.activeIndicators.includes(id)
            ? { activeIndicators: s.activeIndicators.filter((x) => x !== id), hiddenIndicators: s.hiddenIndicators.filter((x) => x !== id) }
            : { activeIndicators: [...s.activeIndicators, id] },
        ),
      removeIndicator: (id) =>
        set((s) => ({
          activeIndicators: s.activeIndicators.filter((x) => x !== id),
          hiddenIndicators: s.hiddenIndicators.filter((x) => x !== id),
        })),
      toggleIndicatorVisibility: (id) =>
        set((s) => ({
          hiddenIndicators: s.hiddenIndicators.includes(id) ? s.hiddenIndicators.filter((x) => x !== id) : [...s.hiddenIndicators, id],
        })),
      toggleFavoriteIndicator: (id) =>
        set((s) => ({
          favoriteIndicators: s.favoriteIndicators.includes(id) ? s.favoriteIndicators.filter((x) => x !== id) : [...s.favoriteIndicators, id],
        })),

      addCompare: (key) => {
        const s = get();
        if (s.compare.length >= MAX_COMPARE || s.compare.some((c) => c.key === key)) return false;
        set({ compare: [...s.compare, { key, hidden: false }] });
        return true;
      },
      removeCompare: (key) => set((s) => ({ compare: s.compare.filter((c) => c.key !== key) })),
      toggleCompareVisibility: (key) =>
        set((s) => ({ compare: s.compare.map((c) => (c.key === key ? { ...c, hidden: !c.hidden } : c)) })),
      clearCompare: () => set({ compare: [] }),

      setLogScale: (v) => set({ logScale: v }),
      setAutoScale: (v) => set({ autoScale: v }),
      resetScale: () => set({ logScale: false, autoScale: true }),

      toggleFeature: (f) => set((s) => ({ [FEATURE_FIELD[f]]: !s[FEATURE_FIELD[f]] })),
      setFeature: (f, on) => set({ [FEATURE_FIELD[f]]: on }),
    }),
    {
      name: "terminal-pasar:chart",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (s) => ({
        activeIndicators: s.activeIndicators,
        hiddenIndicators: s.hiddenIndicators,
        favoriteIndicators: s.favoriteIndicators,
        coneEnabled: s.coneEnabled,
        autoSetupEnabled: s.autoSetupEnabled,
        setupMode: s.setupMode,
        setupBiasOverride: s.setupBiasOverride,
      }),
    },
  ),
);

/** Warna stabil untuk pembanding ke-i. */
export const compareColor = (index: number) => COMPARE_COLORS[index % COMPARE_COLORS.length];
