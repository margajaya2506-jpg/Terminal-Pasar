"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { DEFAULT_RISK_PCT } from "@/lib/quant/positionSizing";

export type SizerCurrency = "IDR" | "USD";

export interface SizerPrefs {
  capital: number;
  riskPct: number;
}

/** Default: Rp100 jt untuk IDR, 10.000 untuk USD; risiko 1% per trade. */
export const DEFAULT_SIZER: Record<SizerCurrency, SizerPrefs> = {
  IDR: { capital: 100_000_000, riskPct: DEFAULT_RISK_PCT },
  USD: { capital: 10_000, riskPct: DEFAULT_RISK_PCT },
};

/** Saham IDX memakai IDR; semua yang lain (USD, USDT, dll.) memakai preferensi USD. */
export const sizerCurrency = (currency: string | undefined): SizerCurrency => (currency === "IDR" ? "IDR" : "USD");

interface SizerState {
  prefs: Record<SizerCurrency, SizerPrefs>;
  setPrefs: (currency: SizerCurrency, patch: Partial<SizerPrefs>) => void;
}

export const useSizerStore = create<SizerState>()(
  persist(
    (set) => ({
      prefs: DEFAULT_SIZER,
      setPrefs: (currency, patch) => set((s) => ({ prefs: { ...s.prefs, [currency]: { ...s.prefs[currency], ...patch } } })),
    }),
    { name: "terminal-pasar-sizer", version: 1, storage: createJSONStorage(() => localStorage), skipHydration: true },
  ),
);
