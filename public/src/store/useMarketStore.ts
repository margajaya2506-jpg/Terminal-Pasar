"use client";

import { create } from "zustand";
import { FALLBACK_QUOTES } from "@/data/assetRegistry";
import type { FeedStatus, LiveQuote, QuotesResponse } from "@/data/types";

export type ClientFeedStatus = FeedStatus | "loading";

export interface PriceTick {
  /** 1 = naik, -1 = turun */
  dir: 1 | -1;
  /** Waktu tick (ms) — dipakai sebagai pemicu animasi flash. */
  at: number;
}

interface MarketState {
  /** Diisi fallback dulu supaya render pertama langsung lengkap. */
  quotesByKey: Record<string, LiveQuote>;
  /** Harga sebelum tick terakhir yang mengubah `last`. */
  prevPriceByKey: Record<string, number>;
  ticks: Record<string, PriceTick>;
  feedStatus: ClientFeedStatus;
  lastUpdated: string | null;
  sources: QuotesResponse["sources"] | null;
  fallbackKeys: string[];
  /** Simbol yang gagal di poll terakhir tapi tetap menampilkan harga live sebelumnya. */
  staleKeys: string[];
  lastError: string | null;

  applySnapshot: (res: QuotesResponse, at?: number) => void;
  markOffline: (error: string) => void;
}

export const useMarketStore = create<MarketState>()((set) => ({
  quotesByKey: { ...FALLBACK_QUOTES },
  prevPriceByKey: {},
  ticks: {},
  feedStatus: "loading",
  lastUpdated: null,
  sources: null,
  fallbackKeys: [],
  staleKeys: [],
  lastError: null,

  applySnapshot: (res, at = Date.now()) =>
    set((s) => {
      const quotesByKey = { ...s.quotesByKey };
      const prevPriceByKey = { ...s.prevPriceByKey };
      const ticks = { ...s.ticks };
      const staleKeys: string[] = [];
      for (const [key, q] of Object.entries(res.quotes)) {
        const old = s.quotesByKey[key];
        // Gagal poll sementara: jangan timpa harga live dengan angka mock.
        if (old && old.source !== "mock" && q.source === "mock") {
          staleKeys.push(key);
          continue;
        }
        if (old && old.last !== q.last) {
          prevPriceByKey[key] = old.last;
          // Peralihan mock → live bukan tick pasar; jangan di-flash.
          const sourceSwitch = old.source === "mock" && q.source !== "mock";
          if (!sourceSwitch) ticks[key] = { dir: q.last > old.last ? 1 : -1, at };
        }
        quotesByKey[key] = q;
      }
      return {
        quotesByKey,
        prevPriceByKey,
        ticks,
        feedStatus: res.status,
        lastUpdated: res.updatedAt,
        sources: res.sources,
        fallbackKeys: res.fallbackKeys,
        staleKeys,
        lastError: null,
      };
    }),

  // Server proxy tidak terjangkau: harga terakhir tetap tampil, status jadi OFFLINE.
  markOffline: (error) =>
    set({ feedStatus: "mock", lastError: error, sources: { binance: false, yahoo: false } }),
}));
