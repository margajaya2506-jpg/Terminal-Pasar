import type { MarketCode } from "@/data/types";

/** Format harga ringkas untuk teks brief (IDX tanpa desimal, lainnya mengikuti desimal aset). */
export function formatTickPrice(v: number, market: MarketCode, decimals: number) {
  const d = market === "IDX" ? 0 : Math.max(decimals, 2);
  return new Intl.NumberFormat("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
}
