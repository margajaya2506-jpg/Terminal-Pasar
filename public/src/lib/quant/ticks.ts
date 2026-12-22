import type { MarketCode } from "@/data/types";

/** Fraksi harga (tick size) BEI. */
export function idxTickSize(price: number): number {
  if (price < 200) return 1;
  if (price < 500) return 2;
  if (price < 2000) return 5;
  if (price < 5000) return 10;
  return 25;
}

export type TickRounding = "nearest" | "up" | "down";

/**
 * Bulatkan harga ke tick valid. IDX memakai fraksi BEI; pasar lain memakai jumlah desimal aset.
 * Untuk IDX, fraksi ditentukan dari harga hasil pembulatan (di batas fraksi dipilih yang valid).
 */
export function roundToTick(
  price: number,
  market: MarketCode,
  decimals: number,
  mode: TickRounding = "nearest",
): number {
  const fn = mode === "up" ? Math.ceil : mode === "down" ? Math.floor : Math.round;
  if (market !== "IDX") {
    const f = 10 ** decimals;
    const scaled = Math.round(price * f * 1e6) / 1e6; // hilangkan galat floating point
    return fn(scaled) / f;
  }
  let tick = idxTickSize(price);
  let out = fn(Math.round((price / tick) * 1e6) / 1e6) * tick;
  // Contoh: 4.998 → tick 10 → 5.000 (tick valid di 5.000 adalah 25; 5.000 tetap kelipatan 25).
  const t2 = idxTickSize(out);
  if (t2 !== tick) {
    tick = t2;
    out = fn(Math.round((price / tick) * 1e6) / 1e6) * tick;
  }
  return out;
}

/** Ukuran lot & tick untuk panel Microstructure. */
export function microstructure(market: MarketCode, decimals: number, lastPrice: number) {
  switch (market) {
    case "IDX":
      return { lotSize: 100, lotUnit: "lembar", tickSize: idxTickSize(lastPrice) };
    case "US":
      return { lotSize: 1, lotUnit: "share", tickSize: 0.01 };
    case "CRYPTO":
      return { lotSize: null, lotUnit: "pecahan", tickSize: Number((10 ** -decimals).toFixed(decimals)) };
    default:
      return { lotSize: null, lotUnit: "—", tickSize: Number((10 ** -decimals).toFixed(decimals)) };
  }
}
