import { describe, expect, it } from "vitest";
import { SAMPLE_BBCA_BROKER_SUMMARY, SAMPLE_REFERENCE_PRICE, analyzeBrokerSummary, buildSampleBrokerSummary, parseBrokerSummary, parseNumber, type BrokerRow } from "../bandarCalculator";

describe("parseNumber", () => {
  it("format Indonesia & Inggris, sufiks M/B/jt", () => {
    expect(parseNumber("185.400.000.000")).toBe(185_400_000_000);
    expect(parseNumber("9.125")).toBe(9_125);
    expect(parseNumber("12,5")).toBe(12.5);
    expect(parseNumber("1,234,567.5")).toBe(1_234_567.5);
    expect(parseNumber("1.234.567,5")).toBe(1_234_567.5);
    expect(parseNumber("3.4B")).toBe(3_400_000_000);
    expect(parseNumber("250M")).toBe(250_000_000);
    expect(parseNumber("1,2jt")).toBe(1_200_000);
    expect(parseNumber("Rp 5.000")).toBe(5_000);
    expect(parseNumber("abc")).toBeNull();
  });
});

describe("parseBrokerSummary", () => {
  it("paste tab dengan header, CSV koma, titik koma, dan spasi; baris rusak dilewati", () => {
    expect(parseBrokerSummary(SAMPLE_BBCA_BROKER_SUMMARY).rows).toHaveLength(8);
    const csv = parseBrokerSummary("Broker,BuyVal,BuyAvg,SellVal,SellAvg\nBK,1000000,9100,400000,9150\nak, 2.000.000, 9.050, 500.000, 9.120");
    expect(csv.rows).toEqual([
      { broker: "BK", buyVal: 1_000_000, buyAvg: 9_100, sellVal: 400_000, sellAvg: 9_150 },
      { broker: "AK", buyVal: 2_000_000, buyAvg: 9_050, sellVal: 500_000, sellAvg: 9_120 },
    ]);
    expect(parseBrokerSummary("BK;1000;10;500;11\nZP | 300 | 10 | 900 | 12").rows.map((r) => r.broker)).toEqual(["BK", "ZP"]);
    expect(parseBrokerSummary("BK   1.000   10   500   11").rows).toHaveLength(1);
    const bad = parseBrokerSummary("BK,1000,10\nXX,abc,1,2,3\nYP,100,10,50,11");
    expect(bad.rows.map((r) => r.broker)).toEqual(["YP"]);
    expect(bad.skipped).toBe(2);
  });
});

describe("analyzeBrokerSummary", () => {
  const rows: BrokerRow[] = [
    { broker: "AA", buyVal: 600, buyAvg: 100, sellVal: 100, sellAvg: 102 }, // +500
    { broker: "BB", buyVal: 300, buyAvg: 104, sellVal: 100, sellAvg: 103 }, // +200
    { broker: "CC", buyVal: 200, buyAvg: 98, sellVal: 100, sellAvg: 99 }, //   +100
    { broker: "DD", buyVal: 150, buyAvg: 101, sellVal: 50, sellAvg: 100 }, //  +100
    { broker: "EE", buyVal: 100, buyAvg: 101, sellVal: 0, sellAvg: 0 }, //     +100
    { broker: "FF", buyVal: 50, buyAvg: 100, sellVal: 1_050, sellAvg: 101 }, // −1000
  ];

  it("net buy/sell, konsentrasi Top 1/3/5, rata-rata bandar & selisih harga", () => {
    const r = analyzeBrokerSummary(rows, 110);
    expect(r.brokers.map((b) => [b.broker, b.netVal])).toEqual([["AA", 500], ["BB", 200], ["CC", 100], ["DD", 100], ["EE", 100], ["FF", -1000]]);
    expect(r.totalNetBuy).toBe(1_000);
    expect(r.top1Pct).toBe(50);
    expect(r.top3Pct).toBe(80);
    expect(r.top5Pct).toBe(100);
    // Top 3 buyer: AA 600@100, BB 300@104, CC 200@98 → (60.000 + 31.200 + 19.600) / 1.100
    expect(r.bandarAvg).toBeCloseTo(110_800 / 1_100, 2);
    expect(r.priceVsBandarPct).toBeCloseTo(((110 - 110_800 / 1_100) / (110_800 / 1_100)) * 100, 2);
    expect(r.topSellers[0].broker).toBe("FF");
  });

  it("status dari net Top 3 buyer vs seller terhadap total nilai beli", () => {
    // (800 − 1000) / 1400 = −14,3% → NORMAL DISTRIBUTION
    expect(analyzeBrokerSummary(rows).status).toBe("NORMAL DISTRIBUTION");
    const big = analyzeBrokerSummary([
      { broker: "AA", buyVal: 900, buyAvg: 100, sellVal: 0, sellAvg: 0 },
      { broker: "BB", buyVal: 100, buyAvg: 100, sellVal: 300, sellAvg: 100 },
      { broker: "CC", buyVal: 0, buyAvg: 0, sellVal: 700, sellAvg: 100 },
    ]);
    // Top 3 buyer net 900 − seller (700 + 200) = 0 → NEUTRAL
    expect(big.status).toBe("NEUTRAL");
    const acc = analyzeBrokerSummary([
      { broker: "AA", buyVal: 900, buyAvg: 100, sellVal: 100, sellAvg: 100 },
      { broker: "BB", buyVal: 100, buyAvg: 100, sellVal: 300, sellAvg: 100 },
      { broker: "CC", buyVal: 100, buyAvg: 100, sellVal: 200, sellAvg: 100 },
      { broker: "DD", buyVal: 0, buyAvg: 0, sellVal: 200, sellAvg: 100 },
      { broker: "EE", buyVal: 0, buyAvg: 0, sellVal: 300, sellAvg: 100 },
    ]);
    // Top 3 seller hanya 3 terbesar (EE 300, BB 200, DD 200 = 700 dari total 1.000 net sell): (800 − 700) / 1100 = 9,1%
    expect(acc.status).toBe("NORMAL ACCUMULATION");
    const mega = analyzeBrokerSummary([
      { broker: "AA", buyVal: 1_000, buyAvg: 100, sellVal: 0, sellAvg: 0 },
      ...["B1", "B2", "B3", "B4", "B5"].map((b) => ({ broker: b, buyVal: 0, buyAvg: 0, sellVal: 200, sellAvg: 100 })),
    ]);
    expect(mega.status).toBe("BIG ACCUMULATION"); // (1000 − 600) / 1000 = 40%
  });

  it("broker kembar digabung, contoh BBCA terbaca dan seimbang", () => {
    const merged = analyzeBrokerSummary([
      { broker: "AA", buyVal: 100, buyAvg: 10, sellVal: 0, sellAvg: 0 },
      { broker: "AA", buyVal: 300, buyAvg: 14, sellVal: 0, sellAvg: 0 },
    ]);
    expect(merged.brokers[0]).toMatchObject({ broker: "AA", buyVal: 400, buyAvg: 13, netVal: 400 });
    const s = analyzeBrokerSummary({ symbol: "BBCA", rows: parseBrokerSummary(SAMPLE_BBCA_BROKER_SUMMARY).rows }, 9_200);
    expect(s.totalBuyVal).toBe(s.totalSellVal);
    expect(s.topBuyers[0].broker).toBe("BK");
    expect(s.status).toBe("NORMAL ACCUMULATION");
    expect(s.bandarAvg).toBeGreaterThan(9_000);
    expect(analyzeBrokerSummary([]).status).toBe("NEUTRAL");
  });
});

describe("buildSampleBrokerSummary", () => {
  it("menskalakan BuyAvg/SellAvg ke harga 5.975 dalam fraksi BEI", () => {
    const text = buildSampleBrokerSummary(5975);
    const rows = parseBrokerSummary(text).rows;
    const base = parseBrokerSummary(SAMPLE_BBCA_BROKER_SUMMARY).rows;
    expect(rows).toHaveLength(8);
    for (const [i, r] of rows.entries()) {
      for (const avg of [r.buyAvg, r.sellAvg]) {
        expect(avg % 25).toBe(0); // fraksi BEI di atas 5.000 = 25
        expect(Math.abs(avg - 5975)).toBeLessThanOrEqual(60);
      }
      expect(r.broker).toBe(base[i].broker);
      expect(r.buyVal).toBe(base[i].buyVal); // nilai transaksi tidak diubah
      expect(r.sellVal).toBe(base[i].sellVal);
    }
    expect(rows[0].buyAvg).toBe(5975); // BK: 9.125 → tepat harga acuan
    const a = analyzeBrokerSummary({ symbol: "BBCA", rows }, 5975);
    expect(a.status).toBe("NORMAL ACCUMULATION");
    expect(Math.abs(a.bandarAvg! - 5975) / 5975).toBeLessThan(0.01);
    expect(Math.abs(a.priceVsBandarPct!)).toBeLessThan(1);
  });

  it("tanpa harga valid kembali ke contoh asli berpatokan 9.125; fraksi kecil tetap valid", () => {
    expect(SAMPLE_REFERENCE_PRICE).toBe(9_125);
    expect(buildSampleBrokerSummary()).toBe(SAMPLE_BBCA_BROKER_SUMMARY);
    expect(buildSampleBrokerSummary(null)).toBe(SAMPLE_BBCA_BROKER_SUMMARY);
    expect(buildSampleBrokerSummary(0)).toBe(SAMPLE_BBCA_BROKER_SUMMARY);
    expect(buildSampleBrokerSummary(Number.NaN)).toBe(SAMPLE_BBCA_BROKER_SUMMARY);
    // Harga sama dengan patokan: hanya dibulatkan ke fraksi 25 (maks. setengah tick).
    const same = parseBrokerSummary(buildSampleBrokerSummary(9125)).rows;
    const base = parseBrokerSummary(SAMPLE_BBCA_BROKER_SUMMARY).rows;
    same.forEach((r, i) => expect(Math.abs(r.buyAvg - base[i].buyAvg)).toBeLessThanOrEqual(12.5));
    const small = parseBrokerSummary(buildSampleBrokerSummary(1_240)).rows;
    expect(small.every((r) => r.buyAvg % 5 === 0 && r.sellAvg % 5 === 0)).toBe(true);
    expect(small[0].buyAvg).toBe(1_240);
  });
});
