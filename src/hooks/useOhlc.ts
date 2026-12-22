"use client";

import { useEffect, useState } from "react";
import type { ChartInterval, OhlcRange, OhlcResponse } from "@/data/types";

const CLIENT_TTL_MS = 60_000;
const cache = new Map<string, { at: number; data: OhlcResponse }>();

export function ohlcUrl(market: string, symbol: string, interval: ChartInterval, range: OhlcRange) {
  const p = new URLSearchParams({ m: market, s: symbol, iv: interval, range });
  return `/api/market/ohlc?${p.toString()}`;
}

interface State {
  data: OhlcResponse | null;
  loading: boolean;
  error: string | null;
}

/**
 * Ambil OHLC dari /api/market/ohlc dengan cache client 60 detik.
 * `enabled = false` → tidak ada request (dipakai fetch HTF yang hanya perlu saat Auto Setup aktif).
 */
export function useOhlc(market: string, symbol: string, interval: ChartInterval, range: OhlcRange, enabled = true): State {
  const url = enabled ? ohlcUrl(market, symbol, interval, range) : null;
  const [state, setState] = useState<State>(() => {
    const hit = url ? cache.get(url) : undefined;
    return { data: hit?.data ?? null, loading: Boolean(url) && !hit, error: null };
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
    setState((s) => ({ data: hit?.data ?? s.data, loading: true, error: null }));
    fetch(url, { signal: controller.signal, cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as OhlcResponse;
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

/** Ambil OHLC beberapa simbol sekaligus (dipakai pembanding). Kunci hasil = `MARKET:SYMBOL`. */
export function useOhlcMulti(keys: readonly string[], interval: ChartInterval, range: OhlcRange): Record<string, OhlcResponse> {
  const sig = keys.join(",");
  const [data, setData] = useState<Record<string, OhlcResponse>>({});

  useEffect(() => {
    const list = sig ? sig.split(",") : [];
    const controller = new AbortController();
    const next: Record<string, OhlcResponse> = {};
    const pending: Promise<void>[] = [];
    for (const key of list) {
      const [m, s] = key.split(":");
      const url = ohlcUrl(m, s, interval, range);
      const hit = cache.get(url);
      if (hit && Date.now() - hit.at < CLIENT_TTL_MS) {
        next[key] = hit.data;
        continue;
      }
      pending.push(
        fetch(url, { signal: controller.signal, cache: "no-store" })
          .then((r) => (r.ok ? (r.json() as Promise<OhlcResponse>) : Promise.reject(new Error(`HTTP ${r.status}`))))
          .then((d) => {
            cache.set(url, { at: Date.now(), data: d });
            next[key] = d;
          })
          .catch(() => undefined),
      );
    }
    setData({ ...next });
    if (pending.length > 0) {
      void Promise.all(pending).then(() => {
        if (!controller.signal.aborted) setData({ ...next });
      });
    }
    return () => controller.abort();
  }, [sig, interval, range]);

  return data;
}
