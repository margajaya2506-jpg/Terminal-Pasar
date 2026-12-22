"use client";

import { useEffect, useState } from "react";
import type { FundamentalsResponse } from "@/lib/market/fundamentals";

const CLIENT_TTL_MS = 30 * 60_000;
const cache = new Map<string, { at: number; data: FundamentalsResponse }>();

interface State {
  data: FundamentalsResponse | null;
  loading: boolean;
  error: string | null;
}

/** Snapshot fundamental + dividen satu saham IDX/US (cache client 30 menit). `enabled=false` → tidak mengambil apa pun. */
export function useFundamentals(market: string | undefined, symbol: string | undefined, enabled = true): State {
  const url = enabled && market && symbol ? `/api/market/fundamentals?${new URLSearchParams({ market, symbol }).toString()}` : null;
  const [state, setState] = useState<State>(() => {
    const hit = url ? cache.get(url) : undefined;
    return { data: hit?.data ?? null, loading: !!url && !hit, error: null };
  });

  useEffect(() => {
    if (!url) {
      setState({ data: null, loading: false, error: null });
      return;
    }
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < CLIENT_TTL_MS) {
      setState({ data: hit.data, loading: false, error: null });
      return;
    }
    const controller = new AbortController();
    setState({ data: hit?.data ?? null, loading: true, error: null });
    fetch(url, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as FundamentalsResponse;
        if (!data || typeof data !== "object" || !("corporateActions" in data)) throw new Error("Respons tidak valid");
        cache.set(url, { at: Date.now(), data });
        setState({ data, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState((s) => ({ data: s.data, loading: false, error: err instanceof Error ? err.message : "Gagal memuat" }));
      });
    return () => controller.abort();
  }, [url]);

  return state;
}

/** Hanya untuk test. */
export function __resetFundamentalsCache() {
  cache.clear();
}
