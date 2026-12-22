import { describe, expect, it } from "vitest";
import { REGISTRY_MAP, getMetasForScope } from "@/data/assetRegistry";
import { mapWithConcurrency } from "../concurrency";
import { YAHOO_BATCH_TIMEOUT_MS, YAHOO_MAX_CONCURRENCY, fetchYahooQuotes } from "../providers/yahoo";
import { getQuotes } from "../quotesService";
import { TTLCache } from "../ttlCache";
import type { LiveQuote } from "@/data/types";
import { YAHOO_BBCA_CHART, json } from "./fixtures";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("mapWithConcurrency", () => {
  it("tidak pernah melebihi batas paralel dan menjaga urutan hasil", async () => {
    let active = 0;
    let peak = 0;
    const out = await mapWithConcurrency(Array.from({ length: 20 }, (_, i) => i), 6, async (n) => {
      active++;
      peak = Math.max(peak, active);
      await sleep(5 + (n % 3));
      active--;
      return n * 2;
    });
    expect(peak).toBe(6);
    expect(out.map((r) => (r.status === "fulfilled" ? r.value : null))).toEqual(Array.from({ length: 20 }, (_, i) => i * 2));
  });

  it("error satu item tidak menghentikan yang lain", async () => {
    const out = await mapWithConcurrency([1, 2, 3], 2, async (n) => {
      if (n === 2) throw new Error("boom");
      return n;
    });
    expect(out.map((r) => r.status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
  });

  it("item yang belum mulai ditolak setelah signal dibatalkan", async () => {
    const ctrl = new AbortController();
    let started = 0;
    const p = mapWithConcurrency([1, 2, 3, 4, 5], 1, async () => {
      started++;
      ctrl.abort();
      return 1;
    }, ctrl.signal);
    const out = await p;
    expect(started).toBe(1);
    expect(out.filter((r) => r.status === "rejected")).toHaveLength(4);
  });

  it("daftar kosong → hasil kosong", async () => {
    expect(await mapWithConcurrency([], 6, async () => 1)).toEqual([]);
  });
});

describe("Yahoo concurrency limiter", () => {
  it("konstanta: 6 request paralel, timeout batch 12 detik", () => {
    expect(YAHOO_MAX_CONCURRENCY).toBe(6);
    expect(YAHOO_BATCH_TIMEOUT_MS).toBe(12_000);
  });

  it("fetchYahooQuotes scope=ALL tidak pernah membuka lebih dari 6 request bersamaan", async () => {
    const metas = getMetasForScope("ALL").filter((m) => m.provider === "yahoo" && m.providerSymbol);
    expect(metas.length).toBeGreaterThan(30);
    let active = 0;
    let peak = 0;
    const fetchImpl = async () => {
      active++;
      peak = Math.max(peak, active);
      await sleep(3);
      active--;
      return json(YAHOO_BBCA_CHART);
    };
    const { quotes, failed } = await fetchYahooQuotes(metas, { fetchImpl, signal: new AbortController().signal });
    expect(peak).toBe(6);
    expect(Object.keys(quotes)).toHaveLength(metas.length);
    expect(failed).toEqual([]);
  });

  it("quotesService memakai timeout Yahoo terpisah dari Binance", async () => {
    const now = () => 0;
    let yahooAborted = false;
    const fetchImpl = (url: string, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        if (url.includes("binance")) return reject(new Error("down"));
        const t = setTimeout(() => resolve(json(YAHOO_BBCA_CHART)), 60);
        init?.signal?.addEventListener("abort", () => {
          yahooAborted = true;
          clearTimeout(t);
          reject(new Error("aborted"));
        });
      });
    // Binance timeout 20 ms, Yahoo 500 ms: Yahoo (60 ms) tetap selesai.
    const res = await getQuotes("IDX", {
      fetchImpl,
      now,
      timeoutMs: 20,
      yahooTimeoutMs: 500,
      cache: new TTLCache<LiveQuote>(now),
      cooldown: new TTLCache<true>(now),
    });
    expect(yahooAborted).toBe(false);
    expect(res.quotes["IDX:BBCA"].source).toBe("yahoo");
    expect(REGISTRY_MAP["IDX:BBCA"].provider).toBe("yahoo");
  });
});
