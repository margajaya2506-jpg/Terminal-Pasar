import type { Asset } from "@/data/mockMarketData";
import { pctBelow52wHigh, relVolume, toScreenerRow, tradedValue } from "./screener";

export type MoversTab = "gainers" | "losers" | "value" | "trending" | "quant4" | "high52";

export const MOVERS_TABS: { id: MoversTab; label: string }[] = [
  { id: "gainers", label: "Top Gainers" },
  { id: "losers", label: "Top Losers" },
  { id: "value", label: "Top Value" },
  { id: "trending", label: "Most Trending" },
  { id: "quant4", label: "Quant4" },
  { id: "high52", label: "52W High" },
];

/** Aset dalam jarak ini dari high 52 minggu dianggap "dekat 52W High". */
export const NEAR_52W_HIGH_PCT = 5;

/**
 * Urutkan aset untuk satu tab movers.
 * - gainers/losers: hanya yang naik/turun, urut % perubahan.
 * - value: nilai transaksi (harga × volume) terbesar.
 * - trending: aset bertanda trending dulu, lalu volume relatif & |% perubahan| terbesar.
 * - quant4: kuartil skor 4, urut skor.
 * - high52: dalam 5% dari high 52 minggu, terdekat dulu.
 */
export function rankMovers(assets: readonly Asset[], tab: MoversTab, limit = 5): Asset[] {
  const list = [...assets];
  let out: Asset[];
  switch (tab) {
    case "gainers":
      out = list.filter((a) => a.changePct > 0).sort((a, b) => b.changePct - a.changePct);
      break;
    case "losers":
      out = list.filter((a) => a.changePct < 0).sort((a, b) => a.changePct - b.changePct);
      break;
    case "value":
      out = list.filter((a) => tradedValue(a) > 0).sort((a, b) => tradedValue(b) - tradedValue(a));
      break;
    case "trending": {
      const heat = (a: Asset) => (a.trending ? 1_000 : 0) + (relVolume(a) ?? 1) * 10 + Math.abs(a.changePct);
      out = list.sort((a, b) => heat(b) - heat(a));
      break;
    }
    case "quant4":
      out = list
        .map((a) => ({ a, r: toScreenerRow(a) }))
        .filter(({ r }) => r.quartile === 4)
        .sort((x, y) => (y.r.score ?? 0) - (x.r.score ?? 0))
        .map(({ a }) => a);
      break;
    case "high52":
      out = list
        .map((a) => ({ a, d: pctBelow52wHigh(a) }))
        .filter((x): x is { a: Asset; d: number } => x.d !== null && x.d <= NEAR_52W_HIGH_PCT)
        .sort((x, y) => x.d - y.d)
        .map(({ a }) => a);
      break;
  }
  return out.slice(0, limit);
}
