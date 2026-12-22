"use client";

import { useEffect, useState } from "react";
import { parseEodScreener, type EodScreenerData } from "@/lib/eod/schema";

/** File statis hasil EOD scan (ditulis GitHub Actions ke `public/data/eod-screener.json`). */
export const EOD_SCREENER_URL = "/data/eod-screener.json";
const TTL_MS = 10 * 60_000;
let cache: { at: number; data: EodScreenerData | null } | null = null;
let inflight: Promise<EodScreenerData | null> | null = null;

/** Muat data EOD sekali (cache 10 menit). File tidak ada / rusak / kosong → `data` null atau `items` kosong. */
export function useEodScreener(): { data: EodScreenerData | null; loading: boolean } {
  const fresh = cache && Date.now() - cache.at < TTL_MS ? cache : null;
  const [state, setState] = useState<{ data: EodScreenerData | null; loading: boolean }>({ data: fresh?.data ?? null, loading: !fresh });
  useEffect(() => {
    if (cache && Date.now() - cache.at < TTL_MS) {
      setState({ data: cache.data, loading: false });
      return;
    }
    let alive = true;
    inflight ??= fetch(EOD_SCREENER_URL, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => parseEodScreener(j))
      .catch(() => null)
      .then((data) => {
        cache = { at: Date.now(), data };
        inflight = null;
        return data;
      });
    void inflight.then((data) => {
      if (alive) setState({ data, loading: false });
    });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

/** Untuk test: kosongkan cache modul. */
export function __resetEodCache() {
  cache = null;
  inflight = null;
}
