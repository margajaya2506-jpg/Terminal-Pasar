import { describe, expect, it } from "vitest";
import { IDX_UNIVERSE } from "@/data/idxUniverse";
import { buildNewsItems, getNews, yahooSymbolFeedUrl } from "../service";
import { matchTickers, scoreSentiment } from "../sentiment";
import { TTLCache } from "@/lib/market/ttlCache";

describe("scoreSentiment (ID + EN)", () => {
  it("positif Indonesia, termasuk frasa multi-kata", () => {
    const r = scoreSentiment("Laba bersih naik 20%, BBCA umumkan dividen jumbo dan buyback");
    expect(r.label).toBe("POSITIF");
    expect(r.positives).toEqual(expect.arrayContaining(["laba bersih naik", "dividen jumbo", "buyback"]));
    expect(r.negatives).toEqual([]);
  });
  it("negatif Indonesia", () => {
    const r = scoreSentiment("Saham GOTO anjlok, asing catat net sell dan rugi bersih membengkak");
    expect(r.label).toBe("NEGATIF");
    expect(r.negatives).toEqual(expect.arrayContaining(["anjlok", "net sell", "rugi bersih"]));
  });
  it("Inggris", () => {
    expect(scoreSentiment("Apple shares surge after earnings beat").label).toBe("POSITIF");
    expect(scoreSentiment("Tesla stock plunges as deliveries miss estimates").label).toBe("NEGATIF");
  });
  it("negasi membalik tanda", () => {
    const r = scoreSentiment("Harga saham tidak naik meski laporan rilis");
    expect(r.negatives).toContain("tidak naik");
    expect(r.label).toBe("NEGATIF");
    expect(scoreSentiment("Shares did not fall today").label).toBe("POSITIF");
  });
  it("netral bila tidak ada kata kunci / seimbang", () => {
    expect(scoreSentiment("RUPS tahunan digelar di Jakarta").label).toBe("NETRAL");
    expect(scoreSentiment("Indeks naik lalu turun").label).toBe("NETRAL");
    expect(scoreSentiment("").score).toBe(0);
  });
});

describe("matchTickers (aman)", () => {
  it("kode IDX huruf besar & utuh", () => {
    expect(matchTickers("BBCA dan BBRI kompak menguat", IDX_UNIVERSE)).toEqual(expect.arrayContaining(["IDX:BBCA", "IDX:BBRI"]));
    expect(matchTickers("bbca menguat", IDX_UNIVERSE)).toEqual([]);
    expect(matchTickers("XBBCAX menguat", IDX_UNIVERSE)).toEqual([]);
  });
  it("kode yang juga kata umum butuh konteks saham", () => {
    expect(IDX_UNIVERSE).toContain("BUKA");
    expect(matchTickers("Toko BUKA sampai malam", IDX_UNIVERSE)).toEqual([]);
    expect(matchTickers("Saham BUKA melonjak", IDX_UNIVERSE)).toEqual(["IDX:BUKA"]);
    expect(matchTickers("Bukalapak (BUKA) catat laba", IDX_UNIVERSE)).toEqual(["IDX:BUKA"]);
    expect(matchTickers("BUKA.JK naik", IDX_UNIVERSE)).toEqual(["IDX:BUKA"]);
  });
  it("judul huruf besar semua tidak menangkap kata biasa tanpa konteks", () => {
    expect(matchTickers("IHSG DITUTUP MENGUAT TIPIS HARI INI", IDX_UNIVERSE)).toEqual([]);
    expect(matchTickers("SAHAM BBCA MENGUAT TAJAM SORE INI", IDX_UNIVERSE)).toEqual(["IDX:BBCA"]);
  });
  it("aset aktif non-IDX: simbol & nama perusahaan; simbol pendek hanya $X / (X)", () => {
    const extra = [
      { key: "US:AAPL", symbol: "AAPL", name: "Apple Inc." },
      { key: "US:F", symbol: "F", name: "Ford Motor" },
    ];
    expect(matchTickers("AAPL beats estimates", IDX_UNIVERSE, extra)).toEqual(["US:AAPL"]);
    expect(matchTickers("Ford Motor recalls cars", IDX_UNIVERSE, extra)).toEqual(["US:F"]);
    expect(matchTickers("F is a letter", IDX_UNIVERSE, extra)).toEqual([]);
    expect(matchTickers("Shares of $F rose", IDX_UNIVERSE, extra)).toEqual(["US:F"]);
  });
});

describe("buildNewsItems & getNews", () => {
  const feed = (title: string, link: string, publishedAt: string | null, summary = "") => ({ title, link, publishedAt, summary, source: "Contoh" });

  it("dedupe link/judul, skor sentimen, tag ticker, urut terbaru", () => {
    const items = buildNewsItems([
      feed("BBRI melonjak setelah laba naik", "https://a.test/1", "2026-12-22T01:00:00Z"),
      feed("BBRI melonjak setelah laba naik!", "https://b.test/dup", "2026-12-22T01:05:00Z"),
      feed("ANTM anjlok", "https://a.test/1", "2026-12-22T02:00:00Z"),
      feed("IHSG anjlok tertekan aksi jual", "https://a.test/3", "2026-12-22T03:00:00Z"),
      feed("Tanpa tanggal", "https://a.test/4", null),
    ]);
    expect(items.map((i) => i.link)).toEqual(["https://a.test/3", "https://a.test/1", "https://a.test/4"]);
    expect(items[1]).toMatchObject({ sentiment: "POSITIF", tickers: ["IDX:BBRI"] });
    expect(items[0].sentiment).toBe("NEGATIF");
    expect(items[2].sentiment).toBe("NETRAL");
  });

  it("getNews: allSettled (sumber gagal dilewati), feed per simbol, hitungan sentimen, cache", async () => {
    const calls: string[] = [];
    const rss = (t: string, l: string) => `<rss><channel><item><title>${t}</title><link>${l}</link><pubDate>Mon, 22 Dec 2026 03:00:00 GMT</pubDate></item></channel></rss>`;
    const fetchImpl = (async (url: string) => {
      calls.push(url);
      if (url.includes("cnbcindonesia")) return new Response(rss("Saham BBCA menguat, laba naik", "https://cnbc.test/1"));
      if (url.includes("kontan")) return new Response("boom", { status: 503 });
      if (url.includes("feeds.finance.yahoo.com")) return new Response(rss("Bank Central Asia shares fall", "https://y.test/2"));
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch;
    const cache = new TTLCache<import("../service").NewsResponse>();
    const r = await getNews("IDX", "BBCA", { fetchImpl, cache }, "IDX");
    expect(r.symbol).toBe("BBCA");
    expect(r.items).toHaveLength(2);
    expect(r.counts).toEqual({ POSITIF: 1, NETRAL: 0, NEGATIF: 1 });
    expect(r.items.every((i) => i.tickers.includes("IDX:BBCA"))).toBe(true);
    expect(r.sources.find((s) => s.id === "kontan-investasi")).toMatchObject({ ok: false, error: "HTTP 503" });
    expect(r.sourcesFailed).toEqual(["Kontan · Investasi"]);
    expect(calls).toContain(yahooSymbolFeedUrl("BBCA.JK"));
    expect(calls.some((u) => u.includes("rssindex"))).toBe(false); // scope IDX tidak memuat feed umum Yahoo
    const n = calls.length;
    await getNews("IDX", "BBCA", { fetchImpl, cache }, "IDX");
    expect(calls.length).toBe(n);
  });

  it("timeout per sumber tidak menggagalkan respons", async () => {
    const fetchImpl = ((url: string, init?: RequestInit) =>
      url.includes("yahoo")
        ? new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("timeout"))))
        : Promise.resolve(new Response("<rss><channel></channel></rss>"))) as unknown as typeof fetch;
    const r = await getNews("US", null, { fetchImpl, cache: new TTLCache(), timeoutMs: 20 });
    expect(r.items).toEqual([]);
    expect(r.sources).toEqual([{ id: "yahoo-finance", name: "Yahoo Finance", ok: false, count: 0, error: "timeout" }]);
  });
});
