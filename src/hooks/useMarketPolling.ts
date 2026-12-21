"use client";

import { useEffect } from "react";
import type { MarketScopeId, QuotesResponse } from "@/data/types";
import { useMarketStore } from "@/store/useMarketStore";

export const POLL_INTERVAL_MS = 25_000;

/**
 * Polling /api/market/quotes: saat mount, lalu tiap 25 detik.
 * Berhenti saat tab tersembunyi dan langsung refresh saat tab aktif kembali.
 */
export function useMarketPolling(scope: MarketScopeId = "ALL", intervalMs = POLL_INTERVAL_MS) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let disposed = false;
    const { applySnapshot, markOffline } = useMarketStore.getState();

    const schedule = () => {
      clearTimeout(timer);
      if (!disposed && document.visibilityState === "visible") timer = setTimeout(poll, intervalMs);
    };

    async function poll() {
      clearTimeout(timer);
      if (disposed || document.visibilityState === "hidden") return;
      controller?.abort();
      const current = (controller = new AbortController());
      try {
        const res = await fetch(`/api/market/quotes?scope=${scope}`, { signal: current.signal, cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        applySnapshot((await res.json()) as QuotesResponse);
      } catch (err) {
        if (current.signal.aborted) return;
        markOffline(err instanceof Error ? err.message : String(err));
      }
      if (controller === current) schedule();
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible") void poll();
      else {
        clearTimeout(timer);
        controller?.abort();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [scope, intervalMs]);
}
