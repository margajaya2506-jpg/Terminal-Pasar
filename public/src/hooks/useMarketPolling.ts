"use client";

import { useEffect } from "react";
import type { MarketScopeId, QuotesResponse } from "@/data/types";
import { REGISTRY_MAP } from "@/data/assetRegistry";
import { useMarketStore } from "@/store/useMarketStore";
import { useTerminalStore } from "@/store/useTerminalStore";

/** Ticker dinamis yang perlu harga: favorit + simbol aktif yang bukan bagian registry (maks. 30). */
export function extraQuoteKeys(favorites: readonly string[], activeKey: string, dynamicKeys: readonly string[]): string[] {
  const dyn = new Set(dynamicKeys);
  return [...new Set([activeKey, ...favorites])].filter((k) => !REGISTRY_MAP[k] && dyn.has(k)).slice(0, 30);
}

export const POLL_INTERVAL_MS = 25_000;

/**
 * Polling /api/market/quotes: saat mount, lalu tiap 25 detik, plus segera saat ada ticker dinamis baru.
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
        const t = useTerminalStore.getState();
        const extra = extraQuoteKeys(t.favorites, t.activeKey, Object.keys(t.dynamicAssets));
        const qs = new URLSearchParams({ scope });
        if (extra.length) qs.set("extra", extra.join(","));
        const res = await fetch(`/api/market/quotes?${qs.toString()}`, { signal: current.signal, cache: "no-store" });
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

    // Ticker dinamis baru (dibuka/difavoritkan) langsung diminta harganya, tidak menunggu siklus 25 detik.
    const extraSig = (t: ReturnType<typeof useTerminalStore.getState>) =>
      extraQuoteKeys(t.favorites, t.activeKey, Object.keys(t.dynamicAssets)).join(",");
    let lastSig = extraSig(useTerminalStore.getState());
    const unsubscribe = useTerminalStore.subscribe((t) => {
      const sig = extraSig(t);
      if (sig === lastSig) return;
      const added = sig.split(",").some((k) => k && !lastSig.split(",").includes(k));
      lastSig = sig;
      if (added) void poll();
    });

    document.addEventListener("visibilitychange", onVisibility);
    void poll();
    return () => {
      disposed = true;
      unsubscribe();
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [scope, intervalMs]);
}
