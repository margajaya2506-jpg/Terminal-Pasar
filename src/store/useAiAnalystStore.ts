"use client";

import { create } from "zustand";

export type AiAnalystTab = "asset" | "financials";

interface AiAnalystState {
  open: boolean;
  tab: AiAnalystTab;
  /** Aset yang dianalisis (default aset aktif). */
  assetKey: string | null;
  openModal: (tab?: AiAnalystTab, assetKey?: string | null) => void;
  setTab: (tab: AiAnalystTab) => void;
  close: () => void;
}

/** Status modal AI Analyst (tidak disimpan). Dibuka dari panel aset & toolbar Supercharts. */
export const useAiAnalystStore = create<AiAnalystState>()((set) => ({
  open: false,
  tab: "asset",
  assetKey: null,
  openModal: (tab = "asset", assetKey = null) => set({ open: true, tab, assetKey }),
  setTab: (tab) => set({ tab }),
  close: () => set({ open: false }),
}));
