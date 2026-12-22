import { describe, expect, it } from "vitest";
import { detectPattern } from "../patterns";
import { barsFromCloses, linear, trendCloses } from "./fixtures";

describe("deteksi pola", () => {
  it("HIGH_TIGHT_FLAG: tiang +40% dalam 25 bar lalu bendera 7 bar sempit", () => {
    const closes = [...Array(60).fill(100), ...linear(100, 140, 25), 138, 136, 137, 139, 137, 138, 138.5];
    expect(detectPattern(barsFromCloses(closes, 0.5)).code).toBe("HIGH_TIGHT_FLAG");
  });

  it("VCP_BREAKOUT: volatilitas menyusut lalu tembus high 20 bar dengan volume besar", () => {
    const wide = Array.from({ length: 80 }, (_, i) => 100 + Math.sin(i) * 3);
    const tight = Array.from({ length: 39 }, (_, i) => 100 + Math.sin(i) * 0.3);
    const closes = [...wide, ...tight, 101.2];
    const bars = barsFromCloses(closes, 0.1, (i) => (i === closes.length - 1 ? 2_500_000 : 1_000_000));
    bars.forEach((b, i) => {
      if (i < 80) {
        b.high = b.close * 1.03;
        b.low = b.close * 0.97;
      }
    });
    // 52W high harus jauh di atas agar tidak bentrok (puncak lama 110)
    bars[5].high = 110;
    expect(detectPattern(bars).code).toBe("VCP_BREAKOUT");
  });

  it("BREAKOUT_52W: close dalam 3% dari high 252 bar", () => {
    const bars = barsFromCloses(trendCloses(260, 0.25, 100, 0.2), 0.5);
    expect(detectPattern(bars).code).toBe("BREAKOUT_52W");
  });

  it("CUP_HANDLE: pullback ±22% dari high kiri, pulih, handle 7 bar", () => {
    const closes = [...linear(112, 125, 45), ...linear(125, 97, 21), ...linear(97, 118, 27), 116, 115, 117, 116, 117.5, 116.5, 117];
    expect(closes.length).toBe(100);
    expect(detectPattern(barsFromCloses(closes, 0.5)).code).toBe("CUP_HANDLE");
  });

  it("PULLBACK_EMA20: uptrend dengan low menguji EMA 20", () => {
    const base = trendCloses(100, 0.3, 100, 0);
    const last = base[base.length - 1];
    const closes = [...base, last * 0.985, last * 0.972, last * 0.962, last * 0.963];
    expect(detectPattern(barsFromCloses(closes, 0.4)).code).toBe("PULLBACK_EMA20");
  });

  it("MEAN_REVERSION: RSI < 32 dan close di bawah lower BB", () => {
    const closes = [...Array(60).fill(100).map((c, i) => c + Math.sin(i) * 0.5), ...linear(100, 82, 10)];
    expect(detectPattern(barsFromCloses(closes, 0.3)).code).toBe("MEAN_REVERSION");
  });

  it("fallback TREND_CONTINUATION: uptrend stabil, jauh dari high 52 minggu, tidak menguji EMA 20", () => {
    const closes = [...linear(100, 150, 20), ...linear(150, 90, 30), ...linear(90, 130, 100)];
    expect(detectPattern(barsFromCloses(closes, 0.4)).code).toBe("TREND_CONTINUATION");
  });

  it("fallback CONSOLIDATION: gerak menyamping tanpa pola", () => {
    const side = barsFromCloses(Array.from({ length: 118 }, (_, i) => 100 + Math.sin(i / 3) * 4 - i * 0.05), 0.5);
    expect(detectPattern(side).code).toBe("CONSOLIDATION");
  });

  it("setiap hasil punya label & alasan", () => {
    const r = detectPattern(barsFromCloses(trendCloses(40, 0.1)));
    expect(r.label.length).toBeGreaterThan(3);
    expect(r.reason.length).toBeGreaterThan(3);
  });
});
