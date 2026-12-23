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
  /** Ada bila level berasal dari rencana yang dikunci. */
  lockedAt?: number;
}

/** Rencana Auto Setup yang dikunci: snapshot level lengkap + waktu kunci (ms). */
export interface LockedSetup extends AdaptiveSetup {
  lockedAt: number;
}

/** Batas jumlah rencana terkunci yang disimpan (yang terlama dibuang). */
export const MAX_LOCKED_SETUPS = 50;

/** Kunci penyimpanan rencana: `${assetKey}:${interval}`, mis. `IDX:BBCA:1D`. */
export const setupLockKey = (assetKey: string, interval: ChartInterval) => `${assetKey}:${interval}`;

/** Tambah/timpa satu kunci lalu pangkas ke `max` entri terbaru (berdasarkan `lockedAt`). */
export function withLockedSetup(map: Record<string, LockedSetup>, lockKey: string, locked: LockedSetup, max = MAX_LOCKED_SETUPS): Record<string, LockedSetup> {
  const next = { ...map, [lockKey]: locked };
  const keys = Object.keys(next);
  if (keys.length <= max) return next;
  const keep = new Set(keys.sort((a, b) => next[b].lockedAt - next[a].lockedAt).slice(0, max));
  if (!keep.has(lockKey)) keep.add(lockKey);
  return Object.fromEntries(Object.entries(next).filter(([k]) => keep.has(k)));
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
  /** Full Cycle Map (DCL · HCL · WCL · 4YCL) di 1D/1W; default mati agar tampilan tetap bersih. */
  cycleMapEnabled: boolean;
  cycleLayers: CycleLayerState;
  toggleCycleMap: () => void;
  setCycleMapEnabled: (on: boolean) => void;
  toggleCycleLayer: (layer: CycleLayerKey) => void;
  /** SMC Structure Lab (v1.5): BOS/CHoCH, FVG, OB, Premium/Discount di semua timeframe; default mati. */
  smcEnabled: boolean;
  smcLayers: SmcLayerState;
  toggleSmc: () => void;
  setSmcEnabled: (on: boolean) => void;
  toggleSmcLayer: (layer: SmcLayerKey) => void;
  /** Gaya Auto Setup: AUTO mengikuti timeframe chart. */
  setupMode: SetupModeOverride;
  /** Arah Auto Setup: AUTO = bias lokal, LONG/SHORT = override manual. */
  setupBiasOverride: SetupBiasOverride;
  setSetupBiasOverride: (bias: SetupBiasOverride) => void;
  /** Tidak disimpan: level Auto Setup aktif dari timeframe chart. */
  liveSetup: LiveSetup | null;
  setSetupMode: (mode: SetupModeOverride) => void;
  setLiveSetup: (setup: LiveSetup | null) => void;
  /** Rencana terkunci per `${assetKey}:${interval}` (disimpan, maks 50). */
  lockedSetups: Record<string, LockedSetup>;
  lockSetup: (lockKey: string, setup: AdaptiveSetup, now?: number) => void;
  unlockSetup: (lockKey: string) => void;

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
export type CycleLayerKey = "dcl" | "wcl" | "fourYear" | "moon";
export type CycleLayerState = Record<CycleLayerKey, boolean>;
/** Layer Moon (v1.4) opt-in: default mati agar Full Cycle Map v1.3 tetap bersih saat Cycles dinyalakan. */
export const DEFAULT_CYCLE_LAYERS: CycleLayerState = { dcl: true, wcl: true, fourYear: true, moon: false };
export type SmcLayerKey = "structure" | "fvg" | "ob" | "pd";
export type SmcLayerState = Record<SmcLayerKey, boolean>;
export const DEFAULT_SMC_LAYERS: SmcLayerState = { structure: true, fvg: true, ob: true, pd: true };
const FEATURE_FIELD = { cone: "coneEnabled", autoSetup: "autoSetupEnabled" } as const;

/** Status on/off fitur chart dari state store. */
export const isFeatureOn = (s: Pick<ChartState, "coneEnabled" | "autoSetupEnabled">, f: ChartFeature) => s[FEATURE_FIELD[f]];

/**
 * Versi data tersimpan. v1 (v1.2): DSS Bressert ditambahkan ke favorit indikator yang sudah ada.
 * v2 (v1.4): `cycleLayers` mendapat field `moon: false` tanpa mengubah pilihan layer lain.
 * v3 (v1.5): `smcEnabled: false` dan `smcLayers` default ditambahkan bila belum ada.
 */
export const CHART_STORE_VERSION = 3;

/** Migrasi state tersimpan versi lama: tambahkan favorit default baru tanpa membuang pilihan pengguna. */
export function migrateChartState(persisted: unknown, version: number): unknown {
  if (!persisted || typeof persisted !== "object") return persisted;
  const state = { ...(persisted as Record<string, unknown>) };
  if (version < 1 && Array.isArray(state.favoriteIndicators) && !state.favoriteIndicators.includes("dss")) {
    state.favoriteIndicators = [...state.favoriteIndicators, "dss"];
  }
  if (version < 2 && state.cycleLayers && typeof state.cycleLayers === "object" && !("moon" in (state.cycleLayers as object))) {
    state.cycleLayers = { ...(state.cycleLayers as Record<string, unknown>), moon: false };
  }
  if (version < 3) {
    if (!("smcEnabled" in state)) state.smcEnabled = false;
    if (!state.smcLayers || typeof state.smcLayers !== "object") state.smcLayers = { ...DEFAULT_SMC_LAYERS };
  }
  return state;
}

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
      cycleMapEnabled: false,
      cycleLayers: DEFAULT_CYCLE_LAYERS,
      // Menyalakan peta siklus mengembalikan semua layer ke aktif.
      toggleCycleMap: () => set((s) => (s.cycleMapEnabled ? { cycleMapEnabled: false } : { cycleMapEnabled: true, cycleLayers: DEFAULT_CYCLE_LAYERS })),
      setCycleMapEnabled: (on) => set(on ? { cycleMapEnabled: true, cycleLayers: DEFAULT_CYCLE_LAYERS } : { cycleMapEnabled: false }),
      toggleCycleLayer: (layer) => set((s) => ({ cycleLayers: { ...s.cycleLayers, [layer]: !s.cycleLayers[layer] } })),
      smcEnabled: false,
      smcLayers: DEFAULT_SMC_LAYERS,
      // Menyalakan SMC mengembalikan semua layer ke aktif.
      toggleSmc: () => set((s) => (s.smcEnabled ? { smcEnabled: false } : { smcEnabled: true, smcLayers: DEFAULT_SMC_LAYERS })),
      setSmcEnabled: (on) => set(on ? { smcEnabled: true, smcLayers: DEFAULT_SMC_LAYERS } : { smcEnabled: false }),
      toggleSmcLayer: (layer) => set((s) => ({ smcLayers: { ...s.smcLayers, [layer]: !s.smcLayers[layer] } })),
      setupMode: "AUTO",
      setupBiasOverride: "AUTO",
      setSetupBiasOverride: (setupBiasOverride) => set({ setupBiasOverride }),
      liveSetup: null,
      setSetupMode: (setupMode) => set({ setupMode }),
      setLiveSetup: (liveSetup) => set({ liveSetup }),
      lockedSetups: {},
      lockSetup: (lockKey, setup, now = Date.now()) => {
        // Simpan hanya field AdaptiveSetup (tanpa key/interval/htf milik LiveSetup).
        const { key: _k, interval: _i, htf: _h, lockedAt: _l, ...levels } = setup as AdaptiveSetup & Partial<LiveSetup> & { lockedAt?: number };
        set((s) => ({ lockedSetups: withLockedSetup(s.lockedSetups, lockKey, { ...levels, lockedAt: now }) }));
      },
      unlockSetup: (lockKey) =>
        set((s) => {
          if (!(lockKey in s.lockedSetups)) return s;
          const next = { ...s.lockedSetups };
          delete next[lockKey];
          return { lockedSetups: next };
        }),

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
      version: CHART_STORE_VERSION,
      migrate: (persisted, version) => migrateChartState(persisted, version) as ChartState,
      partialize: (s) => ({
        activeIndicators: s.activeIndicators,
        hiddenIndicators: s.hiddenIndicators,
        favoriteIndicators: s.favoriteIndicators,
        coneEnabled: s.coneEnabled,
        autoSetupEnabled: s.autoSetupEnabled,
        cycleMapEnabled: s.cycleMapEnabled,
        cycleLayers: s.cycleLayers,
        smcEnabled: s.smcEnabled,
        smcLayers: s.smcLayers,
        setupMode: s.setupMode,
        setupBiasOverride: s.setupBiasOverride,
        lockedSetups: s.lockedSetups,
      }),
    },
  ),
);

/** Warna stabil untuk pembanding ke-i. */
export const compareColor = (index: number) => COMPARE_COLORS[index % COMPARE_COLORS.length];
