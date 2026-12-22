import { beforeEach, describe, expect, it } from "vitest";
import { __resetCrumb, evaluateFundamentalHealth, getFundamentals, parseQuoteSummary, type Fundamentals } from "../fundamentals";
import { TTLCache } from "../ttlCache";

const base: Fundamentals = { per: null, forwardPer: null, pbv: null, roePct: null, derPct: null, netMarginPct: null, eps: null, marketCap: null, currency: null };
const F = (p: Partial<Fundamentals>): Fundamentals => ({ ...base, ...p });

const QS = {
  quoteSummary: {
    result: [
      {
        summaryDetail: { trailingPE: { raw: 18.456, fmt: "18.46" }, forwardPE: { raw: 16.2 }, currency: "IDR" },
        defaultKeyStatistics: { priceToBook: { raw: 3.912 }, trailingEps: { raw: 462.3 }, profitMargins: { raw: 0.41 } },
        financialData: { returnOnEquity: { raw: 0.2134 }, debtToEquity: { raw: 12.5 }, profitMargins: { raw: 0.4567 } },
        price: { marketCap: { raw: 1.05e15 }, currency: "IDR" },
      },
    ],
    error: null,
  },
};

describe("parseQuoteSummary", () => {
  it("memetakan modul Yahoo ke rasio (persen untuk ROE & margin, DER apa adanya)", () => {
    expect(parseQuoteSummary(QS)).toEqual({ per: 18.46, forwardPer: 16.2, pbv: 3.91, roePct: 21.34, derPct: 12.5, netMarginPct: 45.67, eps: 462.3, marketCap: 1.05e15, currency: "IDR" });
  });
  it("tanpa angka / respons rusak → null (tidak dikarang)", () => {
    expect(parseQuoteSummary({ quoteSummary: { result: [{ summaryDetail: {}, price: { currency: "IDR" } }] } })).toBeNull();
    expect(parseQuoteSummary({ quoteSummary: { result: null, error: { code: "Unauthorized" } } })).toBeNull();
    expect(parseQuoteSummary(null)).toBeNull();
    expect(parseQuoteSummary({ quoteSummary: { result: [{ summaryDetail: { trailingPE: { raw: "x" } } }] } })).toBeNull();
  });
});

describe("evaluateFundamentalHealth", () => {
  it("BELUM TERSEDIA bila PER & PBV kosong", () => {
    expect(evaluateFundamentalHealth(null).label).toBe("BELUM TERSEDIA");
    expect(evaluateFundamentalHealth(F({ roePct: 20 })).label).toBe("BELUM TERSEDIA");
  });
  it("MENARIK: murah, tidak ada sinyal mahal, laba positif, ROE ≥ 10", () => {
    const h = evaluateFundamentalHealth(F({ per: 9.5, pbv: 1.2, roePct: 17, eps: 100 }));
    expect(h.label).toBe("MENARIK");
    expect(h.flags.map((f) => f.text)).toEqual(expect.arrayContaining(["PER 9.5× rendah", "PBV 1.20× rendah", "ROE 17.0% tinggi"]));
  });
  it("murah tapi ROE rendah → WAJAR", () => {
    expect(evaluateFundamentalHealth(F({ per: 8, pbv: 0.9, roePct: 6 })).label).toBe("WAJAR");
  });
  it("MAHAL: sinyal mahal tanpa sinyal murah, atau laba negatif", () => {
    expect(evaluateFundamentalHealth(F({ per: 40, pbv: 6 })).label).toBe("MAHAL");
    const loss = evaluateFundamentalHealth(F({ per: -12, pbv: 0.8, eps: -50 }));
    expect(loss.label).toBe("MAHAL");
    expect(loss.flags.some((f) => f.text.startsWith("Laba negatif"))).toBe(true);
  });
  it("campuran murah + mahal → WAJAR; bendera DER tinggi & margin", () => {
    const h = evaluateFundamentalHealth(F({ per: 10, pbv: 4, derPct: 220, netMarginPct: 25, roePct: 30 }));
    expect(h.label).toBe("WAJAR");
    expect(h.flags.map((f) => f.text)).toEqual(expect.arrayContaining(["DER 2.20× tinggi", "Margin bersih 25.0%"]));
  });
});

/* ---------------- service dengan fetch tiruan ---------------- */

const T0 = 1_700_000_000;
const chartJson = {
  chart: {
    result: [
      {
        meta: { currency: "IDR", regularMarketPrice: 9_000 },
        timestamp: Array.from({ length: 40 }, (_, i) => T0 + i * 86_400),
        indicators: { quote: [{ open: Array(40).fill(9_000), high: Array(40).fill(9_100), low: Array(40).fill(8_900), close: Array(40).fill(9_000), volume: Array(40).fill(1e6) }] },
        events: { dividends: { a: { amount: 270, date: T0 + 30 * 86_400 } } },
      },
    ],
  },
};

type Fake = { ok: boolean; status: number; headers: Headers; text: () => Promise<string>; json: () => Promise<unknown> };
const resp = (status: number, body: unknown, headers: [string, string][] = []): Fake => ({
  ok: status >= 200 && status < 300,
  status,
  headers: new Headers(headers),
  text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  json: async () => body,
});

function fakeFetch(opts: { crumbStatus?: number; chartStatus?: number; summary?: unknown }) {
  const calls: { url: string; cookie?: string }[] = [];
  const impl = async (url: string, init?: RequestInit) => {
    calls.push({ url, cookie: (init?.headers as Record<string, string> | undefined)?.cookie });
    if (url.startsWith("https://fc.yahoo.com")) return resp(404, "", [["set-cookie", "A3=d=AQABBtest; Expires=Wed, 01 Jan 2027 00:00:00 GMT; Domain=.yahoo.com; Path=/; Secure; HttpOnly"]]);
    if (url.includes("/v1/test/getcrumb")) return resp(opts.crumbStatus ?? 200, "abcCRUMB1");
    if (url.includes("/v10/finance/quoteSummary/")) return resp(200, opts.summary ?? QS);
    if (url.includes("/v8/finance/chart/")) return resp(opts.chartStatus ?? 200, chartJson);
    return resp(404, "");
  };
  return { calls, impl: impl as unknown as (input: string, init?: RequestInit) => Promise<Response> };
}

describe("getFundamentals", () => {
  beforeEach(() => __resetCrumb());

  it("menggabungkan dividen (chart 5Y) + rasio quoteSummary dengan cookie & crumb", async () => {
    const f = fakeFetch({});
    const r = (await getFundamentals("IDX", "BBCA", { fetchImpl: f.impl, cache: new TTLCache(), now: () => T0 * 1000 }))!;
    expect(r.key).toBe("IDX:BBCA");
    expect(r.price).toBe(9_000);
    expect(r.corporateActions.ttmDividend).toBe(270);
    expect(r.corporateActions.dividendYieldPct).toBe(3);
    expect(r.fundamentals?.roePct).toBe(21.34);
    expect(r.health.label).toBe("MAHAL"); // PBV 3,91 tanpa sinyal murah
    expect(r.sources).toEqual({ chart: "ok", quoteSummary: "ok" });
    const qs = f.calls.find((c) => c.url.includes("quoteSummary"))!;
    expect(qs.url).toContain("crumb=abcCRUMB1");
    expect(qs.url).toContain("BBCA.JK");
    expect(qs.cookie).toBe("A3=d=AQABBtest");
  });

  it("quoteSummary diblokir → tetap ada aksi korporasi, fundamentals null, label BELUM TERSEDIA", async () => {
    const f = fakeFetch({ crumbStatus: 401 });
    const r = (await getFundamentals("IDX", "BBCA", { fetchImpl: f.impl, cache: new TTLCache() }))!;
    expect(r.fundamentals).toBeNull();
    expect(r.health.label).toBe("BELUM TERSEDIA");
    expect(r.sources.quoteSummary).toBe("blocked");
    expect(r.corporateActions.dividends).toHaveLength(1);
    expect(f.calls.some((c) => c.url.includes("quoteSummary"))).toBe(false);
  });

  it("cache 6 jam untuk hasil sukses; gagal total tidak di-cache", async () => {
    const cache = new TTLCache<never>() as unknown as TTLCache<import("../fundamentals").FundamentalsResponse>;
    const ok = fakeFetch({});
    await getFundamentals("US", "AAPL", { fetchImpl: ok.impl, cache });
    const n = ok.calls.length;
    await getFundamentals("US", "AAPL", { fetchImpl: ok.impl, cache });
    expect(ok.calls.length).toBe(n);

    __resetCrumb();
    const bad = fakeFetch({ crumbStatus: 403, chartStatus: 500 });
    const cache2 = new TTLCache<import("../fundamentals").FundamentalsResponse>();
    const r1 = (await getFundamentals("IDX", "BBRI", { fetchImpl: bad.impl, cache: cache2 }))!;
    expect(r1.sources).toEqual({ chart: "error", quoteSummary: "blocked" });
    expect(r1.corporateActions.dividends).toEqual([]);
    expect(cache2.size).toBe(0);
  });

  it("bukan saham IDX/US → null", async () => {
    const f = fakeFetch({});
    expect(await getFundamentals("CRYPTO", "BTCUSDT", { fetchImpl: f.impl, cache: new TTLCache() })).toBeNull();
    expect(await getFundamentals("IDX", "???", { fetchImpl: f.impl, cache: new TTLCache() })).toBeNull();
    expect(f.calls).toHaveLength(0);
  });
});
