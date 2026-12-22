"use client";

import { useEffect, useState } from "react";
import type { MacroResponse } from "@/data/macroTypes";

const CLIENT_TTL_MS = 5 * 60_000;
const URL = "/api/market/macro";

/** Validasi bentuk minimal supaya panel tidak crash bila server mengirim respons lain. */
export function isMacroResponse(v: unknown): v is MacroResponse {
  const m = v as MacroResponse | null;
  return (
    !!m &&
    Array.isArray(m.bonds?.rows) &&
    Array.isArray(m.economy) &&
    Array.isArray(m.earnings) &&
    Array.isArray(m.ipos) &&
    !!m.economicCalendar &&
    Array.isArray(m.economicCalendar.thisWeek) &&
    !!m.sources
  );
}

let cache: { at: number; data: MacroResponse } | null = null;
let inflight: Promise<MacroResponse> | null = null;

function load(): Promise<MacroResponse> {
  inflight ??= fetch(URL, { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as MacroResponse;
      if (!isMacroResponse(data)) throw new Error("format respons tidak dikenal");
      cache = { at: Date.now(), data };
      return data;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

interface State {
  data: MacroResponse | null;
  loading: boolean;
  error: string | null;
}

/** Dataset Macro & Calendars bersama untuk semua panel (satu request, cache client 5 menit). */
export function useMacro(): State {
  const [state, setState] = useState<State>(() => ({ data: cache?.data ?? null, loading: !cache, error: null }));
  useEffect(() => {
    if (cache && Date.now() - cache.at < CLIENT_TTL_MS) {
      setState({ data: cache.data, loading: false, error: null });
      return;
    }
    let alive = true;
    load()
      .then((data) => alive && setState({ data, loading: false, error: null }))
      .catch((err: unknown) => alive && setState((s) => ({ ...s, loading: false, error: err instanceof Error ? err.message : String(err) })));
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

/** Hanya untuk test: kosongkan cache modul. */
export function __resetMacroCache() {
  cache = null;
  inflight = null;
}
