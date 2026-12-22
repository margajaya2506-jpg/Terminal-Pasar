import { describe, expect, it } from "vitest";
import { describeFailedSymbols, failedSymbolCodes } from "../failedSymbols";

describe("failedSymbols", () => {
  it("mengambil kode dari key MARKET:SYMBOL tanpa duplikat", () => {
    expect(failedSymbolCodes(["IDX:BBCA", "CRYPTO:BTCUSDT", "IDX:BBCA", "TLKM"])).toEqual(["BBCA", "BTCUSDT", "TLKM"]);
  });

  it("tooltip mencantumkan maksimal 5 kode lalu +N lainnya", () => {
    expect(describeFailedSymbols([])).toBeNull();
    expect(describeFailedSymbols(["IDX:BBCA", "US:AAPL"])).toBe("2 simbol gagal diambil di poll terakhir: BBCA, AAPL");
    const keys = ["IDX:A1", "IDX:A2", "IDX:A3", "IDX:A4", "IDX:A5", "IDX:A6", "IDX:A7"];
    expect(describeFailedSymbols(keys)).toBe("7 simbol gagal diambil di poll terakhir: A1, A2, A3, A4, A5 +2 lainnya");
  });
});
