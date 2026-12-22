import { beforeEach, describe, expect, it } from "vitest";
import { FALLBACK_QUOTES } from "@/data/assetRegistry";
import type { QuotesResponse } from "@/data/types";
import { useMarketStore } from "@/store/useMarketStore";

const snapshot = (quotes: QuotesResponse["quotes"], status: QuotesResponse["status"] = "live"): QuotesResponse => ({
  status,
  updatedAt: "2026-12-20T16:00:00.000Z",
  scope: "ALL",
  sources: { binance: true, yahoo: true },
  fallbackKeys: [],
  quotes,
});

describe("useMarketStore", () => {
  beforeEach(() => {
    useMarketStore.setState({ quotesByKey: { ...FALLBACK_QUOTES }, prevPriceByKey: {}, ticks: {}, feedStatus: "loading" });
  });

  it("render pertama sudah berisi fallback", () => {
    expect(useMarketStore.getState().quotesByKey["IDX:BBCA"].last).toBe(9850);
  });

  it("mencatat harga sebelumnya dan arah tick", () => {
    const live = { ...FALLBACK_QUOTES["IDX:BBCA"], source: "yahoo" as const, last: 8100 };
    useMarketStore.getState().applySnapshot(snapshot({ "IDX:BBCA": live }), 1);
    // mock → live: harga sebelumnya dicatat, tapi tidak dianggap tick (tidak flash)
    expect(useMarketStore.getState().prevPriceByKey["IDX:BBCA"]).toBe(9850);
    expect(useMarketStore.getState().ticks["IDX:BBCA"]).toBeUndefined();

    useMarketStore.getState().applySnapshot(snapshot({ "IDX:BBCA": { ...live, last: 8125 } }), 2);
    expect(useMarketStore.getState().prevPriceByKey["IDX:BBCA"]).toBe(8100);
    expect(useMarketStore.getState().ticks["IDX:BBCA"]).toEqual({ dir: 1, at: 2 });

    useMarketStore.getState().applySnapshot(snapshot({ "IDX:BBCA": { ...live, last: 8100 } }), 3);
    expect(useMarketStore.getState().ticks["IDX:BBCA"]).toEqual({ dir: -1, at: 3 });
    expect(useMarketStore.getState().feedStatus).toBe("live");
  });

  it("harga sama tidak memicu tick", () => {
    const live = { ...FALLBACK_QUOTES["US:NVDA"], source: "yahoo" as const };
    useMarketStore.getState().applySnapshot(snapshot({ "US:NVDA": live }), 1);
    useMarketStore.getState().applySnapshot(snapshot({ "US:NVDA": live }), 2);
    expect(useMarketStore.getState().ticks["US:NVDA"]).toBeUndefined();
  });

  it("proxy tidak terjangkau → OFFLINE, harga terakhir tetap ada", () => {
    useMarketStore.getState().markOffline("HTTP 502");
    const s = useMarketStore.getState();
    expect(s.feedStatus).toBe("mock");
    expect(s.lastError).toBe("HTTP 502");
    expect(s.quotesByKey["IDX:BBCA"]).toBeDefined();
  });
});

describe("useMarketStore — proteksi harga live", () => {
  beforeEach(() => {
    useMarketStore.setState({ quotesByKey: { ...FALLBACK_QUOTES }, prevPriceByKey: {}, ticks: {}, feedStatus: "loading", staleKeys: [] });
  });

  it("quote mock dari poll yang gagal tidak menimpa harga live sebelumnya", () => {
    const live = { ...FALLBACK_QUOTES["IDX:BBCA"], source: "yahoo" as const, last: 8125, asOf: "2026-12-20T09:00:00.000Z" };
    useMarketStore.getState().applySnapshot(snapshot({ "IDX:BBCA": live }), 1);
    useMarketStore.getState().applySnapshot(snapshot({ "IDX:BBCA": FALLBACK_QUOTES["IDX:BBCA"] }, "partial"), 2);
    const s = useMarketStore.getState();
    expect(s.quotesByKey["IDX:BBCA"]).toEqual(live);
    expect(s.feedStatus).toBe("partial");
    expect(s.staleKeys).toEqual(["IDX:BBCA"]);
    expect(s.ticks["IDX:BBCA"]).toBeUndefined();
  });

  it("status mock tetap tercatat walau semua harga live dipertahankan", () => {
    const live = { ...FALLBACK_QUOTES["US:NVDA"], source: "yahoo" as const, last: 190 };
    useMarketStore.getState().applySnapshot(snapshot({ "US:NVDA": live }), 1);
    useMarketStore.getState().applySnapshot(snapshot({ "US:NVDA": FALLBACK_QUOTES["US:NVDA"] }, "mock"), 2);
    expect(useMarketStore.getState().feedStatus).toBe("mock");
    expect(useMarketStore.getState().quotesByKey["US:NVDA"].last).toBe(190);
  });

  it("simbol yang belum pernah live tetap menerima harga mock", () => {
    useMarketStore.getState().applySnapshot(snapshot({ "COMMODITIES:CPO": FALLBACK_QUOTES["COMMODITIES:CPO"] }, "partial"), 1);
    expect(useMarketStore.getState().quotesByKey["COMMODITIES:CPO"].source).toBe("mock");
    expect(useMarketStore.getState().staleKeys).toEqual([]);
  });

  it("live baru setelah stale kembali memperbarui harga", () => {
    const live = { ...FALLBACK_QUOTES["IDX:BBCA"], source: "yahoo" as const, last: 8125 };
    useMarketStore.getState().applySnapshot(snapshot({ "IDX:BBCA": live }), 1);
    useMarketStore.getState().applySnapshot(snapshot({ "IDX:BBCA": FALLBACK_QUOTES["IDX:BBCA"] }, "mock"), 2);
    useMarketStore.getState().applySnapshot(snapshot({ "IDX:BBCA": { ...live, last: 8150 } }), 3);
    expect(useMarketStore.getState().quotesByKey["IDX:BBCA"].last).toBe(8150);
    expect(useMarketStore.getState().ticks["IDX:BBCA"]).toEqual({ dir: 1, at: 3 });
    expect(useMarketStore.getState().staleKeys).toEqual([]);
  });
});
