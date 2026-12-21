import { describe, expect, it } from "vitest";
import { ASSET_REGISTRY, FALLBACK_QUOTES, assetKey } from "@/data/assetRegistry";
import type { LiveQuote } from "@/data/types";
import { getQuotes, QUOTE_TTL_MS } from "../quotesService";
import { TTLCache } from "../ttlCache";
import { hangingFetch, json, mockFetch, yahooChartFrom } from "./fixtures";

const NOW = Date.UTC(2026, 11, 20, 16, 0, 0);

function setup(handler: Parameters<typeof mockFetch>[0], clock = { now: NOW }) {
  const { fn, calls } = mockFetch(handler);
  const deps = {
    fetchImpl: fn,
    now: () => clock.now,
    timeoutMs: 200,
    cache: new TTLCache<LiveQuote>(() => clock.now),
    cooldown: new TTLCache<true>(() => clock.now),
  };
  return { deps, calls, clock };
}

/** Provider sehat: Binance & Yahoo menjawab semua simbol (harga = fallback × 1.01). */
function healthyHandler(url: string) {
  if (url.includes("api.binance.com/api/v3/ticker/24hr")) {
    const symbols: string[] = JSON.parse(decodeURIComponent(url.split("symbols=")[1]));
    return json(
      symbols.map((s) => {
        const last = FALLBACK_QUOTES[`CRYPTO:${s}`].last * 1.01;
        return { symbol: s, lastPrice: String(last), priceChange: "1", priceChangePercent: "0.5", volume: "10", closeTime: NOW };
      }),
    );
  }
  if (url.includes("finance.yahoo.com/v8/finance/chart/")) {
    const sym = decodeURIComponent(url.split("/chart/")[1].split("?")[0]);
    const meta = ASSET_REGISTRY.find((m) => m.providerSymbol === sym)!;
    const fb = FALLBACK_QUOTES[assetKey(meta.market, meta.symbol)];
    const t = NOW / 1000;
    return json(yahooChartFrom([[t - 86_400, fb.last, fb.last, fb.last, fb.last, 1], [t, fb.last, fb.last * 1.02, fb.last, fb.last * 1.01, 2]]));
  }
  return new Response("not found", { status: 404 });
}

const supportedKeys = ASSET_REGISTRY.filter((m) => m.providerSymbol).map((m) => assetKey(m.market, m.symbol));
const unsupportedKeys = ASSET_REGISTRY.filter((m) => !m.providerSymbol).map((m) => assetKey(m.market, m.symbol));

describe("getQuotes — status & fallback", () => {
  it("semua provider sehat → status live", async () => {
    const { deps } = setup(healthyHandler);
    const res = await getQuotes("ALL", deps);
    expect(res.status).toBe("live");
    expect(res.sources).toEqual({ binance: true, yahoo: true });
    expect(Object.keys(res.quotes)).toHaveLength(ASSET_REGISTRY.length);
    expect(res.fallbackKeys.sort()).toEqual([...unsupportedKeys].sort());
    for (const k of supportedKeys) expect(res.quotes[k].source).not.toBe("mock");
    expect(res.quotes["CRYPTO:BTCUSDT"].source).toBe("binance");
    expect(res.quotes["IDX:BBCA"].source).toBe("yahoo");
    expect(res.updatedAt).toBe("2026-12-20T16:00:00.000Z");
  });

  it("Yahoo gagal, Binance sehat → status partial, simbol Yahoo memakai fallback", async () => {
    const { deps } = setup((url) => (url.includes("yahoo") ? new Response("rate limited", { status: 429 }) : healthyHandler(url)));
    const res = await getQuotes("ALL", deps);
    expect(res.status).toBe("partial");
    expect(res.sources).toEqual({ binance: true, yahoo: false });
    expect(res.quotes["IDX:BBCA"]).toEqual(FALLBACK_QUOTES["IDX:BBCA"]);
    expect(res.fallbackKeys).toContain("IDX:BBCA");
    expect(res.quotes["CRYPTO:BTCUSDT"].source).toBe("binance");
  });

  it("jaringan mati total → status mock, tidak melempar, semua quote = FALLBACK_QUOTES", async () => {
    const { deps } = setup(() => {
      throw new TypeError("fetch failed");
    });
    const res = await getQuotes("ALL", deps);
    expect(res.status).toBe("mock");
    expect(res.sources).toEqual({ binance: false, yahoo: false });
    for (const m of ASSET_REGISTRY) {
      const k = assetKey(m.market, m.symbol);
      expect(res.quotes[k]).toEqual(FALLBACK_QUOTES[k]);
    }
    expect(res.fallbackKeys).toHaveLength(ASSET_REGISTRY.length);
  });

  it("payload aneh dari Binance → fallback", async () => {
    const { deps } = setup((url) => (url.includes("binance") ? json({ code: -1100, msg: "Illegal characters" }) : healthyHandler(url)));
    const res = await getQuotes("CRYPTO", deps);
    expect(res.status).toBe("mock");
    expect(res.quotes["CRYPTO:BTCUSDT"].source).toBe("mock");
  });

  it("provider menggantung → dibatalkan oleh timeout lalu fallback", async () => {
    const { deps } = setup(() => new Response());
    deps.fetchImpl = hangingFetch;
    deps.timeoutMs = 50;
    const started = Date.now();
    const res = await getQuotes("CRYPTO", deps);
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(res.status).toBe("mock");
  });

  it("provider yang gagal total masuk cooldown (tidak di-spam)", async () => {
    const { deps, calls } = setup((url) => (url.includes("binance") ? new Response("down", { status: 503 }) : healthyHandler(url)));
    await getQuotes("CRYPTO", deps);
    await getQuotes("CRYPTO", deps);
    expect(calls.filter((u) => u.includes("binance"))).toHaveLength(1);
  });
});

describe("getQuotes — TTL cache", () => {
  it("permintaan kedua dalam 25 detik dilayani dari cache", async () => {
    const { deps, calls, clock } = setup(healthyHandler);
    await getQuotes("CRYPTO", deps);
    expect(calls).toHaveLength(1);
    clock.now += QUOTE_TTL_MS - 1;
    const second = await getQuotes("CRYPTO", deps);
    expect(calls).toHaveLength(1);
    expect(second.status).toBe("live");
    clock.now += 1;
    await getQuotes("CRYPTO", deps);
    expect(calls).toHaveLength(2);
  });

  it("permintaan bersamaan hanya memicu satu batch ke provider", async () => {
    const { deps, calls } = setup(healthyHandler);
    await Promise.all([getQuotes("CRYPTO", deps), getQuotes("CRYPTO", deps), getQuotes("CRYPTO", deps)]);
    expect(calls).toHaveLength(1);
  });
});
