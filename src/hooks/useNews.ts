"use client";

import { useEffect, useState } from "react";
import type { NewsResponse, NewsScope } from "@/lib/news/service";

const CLIENT_TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; data: NewsResponse }>();

interface State {
  data: NewsResponse | null;
  loading: boolean;
  error: string | null;
}

/** Radar berita untuk scope (dan simbol opsional). Cache client 5 menit. */
export function useNews(scope: NewsScope | null, symbol?: string | null, market?: string | null): State {
  const params = scope ? new URLSearchParams({ scope, ...(symbol ? { symbol } : {}), ...(market && symbol ? { market } : {}) }) : null;
  const url = params ? `/api/market/news?${params.toString()}` : null;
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
        const data = (await res.json()) as NewsResponse;
        if (!data || !Array.isArray(data.items)) throw new Error("Respons tidak valid");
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

export function __resetNewsCache() {
  cache.clear();
}
