import { describe, expect, it } from "vitest";
import { extraQuoteKeys } from "../useMarketPolling";

describe("extraQuoteKeys", () => {
  it("hanya mengirim ticker dinamis di luar registry (aktif + favorit), tanpa duplikat", () => {
    const keys = extraQuoteKeys(["IDX:BBCA", "US:PLTR", "US:PLTR"], "CRYPTO:PEPEUSDT", ["US:PLTR", "CRYPTO:PEPEUSDT", "US:SOFI"]);
    expect(keys).toEqual(["CRYPTO:PEPEUSDT", "US:PLTR"]);
  });

  it("mengabaikan key yang tidak punya metadata dinamis dan membatasi 30 key", () => {
    expect(extraQuoteKeys(["US:ZZZZ"], "IDX:BBCA", [])).toEqual([]);
    const many = Array.from({ length: 40 }, (_, i) => `US:T${String.fromCharCode(65 + (i % 26))}${i}`);
    expect(extraQuoteKeys(many, "IDX:BBCA", many)).toHaveLength(30);
  });
});
