import type { ChartInterval, OhlcBar } from "@/data/types";
import { BINANCE_INTERVAL } from "./intervals";

/** Endpoint publik market data Binance (tanpa API key). */
export const BINANCE_STREAM_BASE = "wss://data-stream.binance.vision/ws";

const SAFE_SYMBOL = /^[A-Z0-9]{2,20}$/;

/** URL stream kline; `null` bila simbol tidak aman dipakai di URL. */
export function binanceKlineStreamUrl(providerSymbol: string, interval: ChartInterval): string | null {
  const sym = providerSymbol.toUpperCase();
  if (!SAFE_SYMBOL.test(sym)) return null;
  return `${BINANCE_STREAM_BASE}/${sym.toLowerCase()}@kline_${BINANCE_INTERVAL[interval]}`;
}

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/**
 * Pesan `<symbol>@kline_<interval>`:
 * `{ e: "kline", s: "BTCUSDT", k: { t, i, o, h, l, c, v, x } }` (angka sebagai string, `t` dalam ms).
 * Mengembalikan bar (waktu dalam detik) atau `null` bila pesan tidak cocok.
 */
export function parseKlineMessage(raw: unknown, expectSymbol?: string): OhlcBar | null {
  let msg: unknown = raw;
  if (typeof raw === "string") {
    try {
      msg = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!msg || typeof msg !== "object") return null;
  const m = msg as { e?: unknown; s?: unknown; k?: Record<string, unknown> };
  if (m.e !== "kline" || !m.k || typeof m.k !== "object") return null;
  if (expectSymbol && typeof m.s === "string" && m.s.toUpperCase() !== expectSymbol.toUpperCase()) return null;
  const t = num(m.k.t);
  const open = num(m.k.o);
  const high = num(m.k.h);
  const low = num(m.k.l);
  const close = num(m.k.c);
  if (t === null || open === null || high === null || low === null || close === null) return null;
  if (!(close > 0) || high < low) return null;
  return { time: Math.floor(t / 1000), open, high, low, close, volume: num(m.k.v) ?? 0 };
}
