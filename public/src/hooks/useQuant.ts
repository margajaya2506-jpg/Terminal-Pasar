"use client";

import { useEffect, useState } from "react";
import type { QuantResponse } from "@/data/types";

const CLIENT_TTL_MS = 2 * 60_000;
const cache = new Map<string, { at: number; data: QuantResponse }>();

interface State {
  data: QuantResponse | null;
  loading: boolean;
  error: string | null;
}

/** Hasil Quant Engine untuk satu simbol (cache client 2 menit). */
export function useQuant(market: string | undefined, symbol: string | undefined): State {
  const url = market && symbol ? `/api/market/quant?${new URLSearchParams({ m: market, s: symbol }).toString()}` : null;
  const [state, setState] = useState<State>(() => {
    const hit = url ? cache.get(url) : undefined;
    return { data: hit?.data ?? null, loading: !!url && !hit, error: null };
  });

  useEffect(() => {
    if (!url) return;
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
        const data = (await res.json()) as QuantResponse;
        cache.set(url, { at: Date.now(), data });
        setState({ data, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState((s) => ({ ...s, loading: false, error: err instanceof Error ? err.message : String(err) }));
      });
    return () => controller.abort();
  }, [url]);

  return state;
}
