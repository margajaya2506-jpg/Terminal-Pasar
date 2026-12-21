import { describe, expect, it } from "vitest";
import { ASSET_REGISTRY, FALLBACK_QUOTES, assetKey } from "@/data/assetRegistry";
import { MARKET_STATS, getQuantProfile, type Asset, type MarketCode } from "@/data/mockMarketData";
import { mergeAsset } from "../mergeAsset";
import { MOVERS_TABS, NEAR_52W_HIGH_PCT, rankMovers } from "../movers";
import {
  ALL_SECTORS,
  defaultSortDir,
  filterRows,
  getSectors,
  pctBelow52wHigh,
  relVolume,
  sectorGroup,
  sortRows,
  toScreenerRow,
  tradedValue,
} from "../screener";

const assets = (m: MarketCode) => ASSET_REGISTRY.filter((a) => a.market === m).map((a) => mergeAsset(a));
const IDX = assets("IDX");
const symbols = (list: { symbol: string }[]) => list.map((a) => a.symbol);

describe("sektor & filter screener", () => {
  it("sectorGroup mengambil sektor utama", () => {
    expect(sectorGroup("Financials · Banks")).toBe("Financials");
    expect(sectorGroup("Layer 1")).toBe("Layer 1");
  });

  it("getSectors unik & urut abjad", () => {
    const s = getSectors(IDX);
    expect(s).toEqual([...new Set(s)].sort((a, b) => a.localeCompare(b)));
    expect(s).toContain("Financials");
    expect(s).toContain("Basic Materials");
  });

  it("filter sektor + query bekerja bersama", () => {
    const rows = IDX.map(toScreenerRow);
    expect(filterRows(rows, { sector: ALL_SECTORS })).toHaveLength(IDX.length);
    const banks = filterRows(rows, { sector: "Financials" });
    expect(symbols(banks).sort()).toEqual(["BBCA", "BBNI", "BBRI", "BMRI"]);
    expect(symbols(filterRows(rows, { sector: "Financials", query: "mandiri" }))).toEqual(["BMRI"]);
    expect(symbols(filterRows(rows, { query: "  bb " })).sort()).toEqual(["BBCA", "BBNI", "BBRI"]);
    expect(filterRows(rows, { sector: "Financials", query: "TLKM" })).toEqual([]);
    expect(symbols(filterRows(rows, { query: "coal" }))).toEqual(["ADRO"]);
  });
});

describe("sorting screener", () => {
  const rows = IDX.map(toScreenerRow);

  it("sort % perubahan turun & naik", () => {
    const desc = sortRows(rows, "changePct", -1);
    expect(desc[0].symbol).toBe("MDKA");
    expect(desc.at(-1)!.symbol).toBe("GOTO");
    expect(sortRows(rows, "changePct", 1)[0].symbol).toBe("GOTO");
  });

  it("sort simbol alfabetis, default arah naik", () => {
    expect(defaultSortDir("symbol")).toBe(1);
    expect(defaultSortDir("value")).toBe(-1);
    const s = symbols(sortRows(rows, "symbol", 1));
    expect(s).toEqual([...s].sort((a, b) => a.localeCompare(b)));
  });

  it("sort value memakai harga × volume", () => {
    const top = sortRows(rows, "value", -1)[0];
    expect(top.value).toBe(Math.max(...rows.map((r) => tradedValue(r))));
  });

  it("sort setup memakai peringkat grade (A+ teratas)", () => {
    const top = sortRows(rows, "setup", -1)[0];
    expect(top.symbol).toBe("MDKA");
    expect(top.grade).toBe("A+");
  });

  it("nilai kosong selalu di bawah apa pun arahnya", () => {
    const fx = assets("FX").map(toScreenerRow); // volume FX = 0 → value null
    const mixed = [...fx, ...rows.slice(0, 2)];
    for (const dir of [1, -1] as const) {
      const sorted = sortRows(mixed, "value", dir);
      expect(sorted.slice(0, 2).every((r) => r.value > 0)).toBe(true);
    }
  });

  it("baris screener membawa data kuant dari profil", () => {
    const r = toScreenerRow(IDX.find((a) => a.symbol === "BBCA")!);
    const p = getQuantProfile("IDX:BBCA", r.last)!;
    expect(r).toMatchObject({ pattern: "CUP_HANDLE", grade: "B+", mlWinProb: p.mlWinProb, score: 74, quartile: 4, sectorGroup: "Financials" });
  });
});

describe("movers", () => {
  it("6 tab sesuai spesifikasi", () => {
    expect(MOVERS_TABS.map((t) => t.label)).toEqual(["Top Gainers", "Top Losers", "Top Value", "Most Trending", "Quant4", "52W High"]);
  });

  it("gainers hanya yang naik, urut menurun; losers sebaliknya", () => {
    const g = rankMovers(IDX, "gainers", 5);
    expect(g.every((a) => a.changePct > 0)).toBe(true);
    expect(g.map((a) => a.changePct)).toEqual([...g.map((a) => a.changePct)].sort((a, b) => b - a));
    expect(g[0].symbol).toBe("MDKA");
    const l = rankMovers(IDX, "losers", 5);
    expect(l.every((a) => a.changePct < 0)).toBe(true);
    expect(l[0].symbol).toBe("GOTO");
  });

  it("top value urut nilai transaksi", () => {
    const v = rankMovers(IDX, "value", 3);
    expect(tradedValue(v[0])).toBeGreaterThanOrEqual(tradedValue(v[1]));
    expect(tradedValue(v[1])).toBeGreaterThanOrEqual(tradedValue(v[2]));
  });

  it("trending: aset bertanda trending selalu di atas", () => {
    const t = rankMovers(IDX, "trending", 8);
    const firstNonTrending = t.findIndex((a) => !a.trending);
    if (firstNonTrending >= 0) expect(t.slice(firstNonTrending).every((a) => !a.trending)).toBe(true);
    expect(t[0].trending).toBe(true);
  });

  it("quant4 hanya kuartil 4, urut skor", () => {
    const q = rankMovers(IDX, "quant4", 10);
    const scores = q.map((a) => getQuantProfile(assetKey(a.market, a.symbol))!.stats.score);
    expect(q.length).toBeGreaterThan(0);
    expect(q.every((a) => getQuantProfile(assetKey(a.market, a.symbol))!.stats.quartile === 4)).toBe(true);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it("52W high: hanya yang dalam 5%, terdekat dulu; harga live baru menembus high → 0%", () => {
    const h = rankMovers(IDX, "high52", 20);
    const d = h.map((a) => pctBelow52wHigh(a)!);
    expect(d.every((x) => x <= NEAR_52W_HIGH_PCT)).toBe(true);
    expect(d).toEqual([...d].sort((a, b) => a - b));
    const bbca = IDX.find((a) => a.symbol === "BBCA")!;
    const breakout: Asset = { ...bbca, last: MARKET_STATS["IDX:BBCA"].high52w * 1.01 };
    expect(pctBelow52wHigh(breakout)).toBe(0);
    expect(rankMovers([breakout], "high52")[0].symbol).toBe("BBCA");
  });

  it("limit dihormati & rel vol dihitung dari rata-rata 20 hari", () => {
    expect(rankMovers(IDX, "value", 2)).toHaveLength(2);
    const a = IDX[0];
    expect(relVolume(a)).toBeCloseTo(FALLBACK_QUOTES[assetKey(a.market, a.symbol)].volume / MARKET_STATS[assetKey(a.market, a.symbol)].avgVolume20, 9);
    expect(relVolume(assets("FX")[0])).toBeNull();
  });
});
