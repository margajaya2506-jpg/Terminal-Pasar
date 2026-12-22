import { describe, expect, it } from "vitest";
import type { OhlcBar } from "@/data/types";
import { REGIME_GUIDANCE, evaluateMarketRegime } from "../marketRegime";

const fromCloses = (closes: number[]): OhlcBar[] => closes.map((c, i) => ({ time: 1_790_000_000 + i * 86_400, open: c, high: c * 1.002, low: c * 0.998, close: c, volume: 1 }));
const series = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));

describe("evaluateMarketRegime", () => {
  it("NORMAL: naik stabil di atas EMA20 & EMA50", () => {
    const r = evaluateMarketRegime(fromCloses(series(120, (i) => 7_000 + i * 5)))!;
    expect(r.regime).toBe("NORMAL");
    expect(r.close).toBeGreaterThan(r.ema50);
    expect(r.drawdown60Pct).toBeLessThan(4);
    expect(r.guidance).toBe(REGIME_GUIDANCE.NORMAL);
  });

  it("CAUTIOUS: koreksi ringan ke bawah EMA20 (drawdown 4–8%)", () => {
    const closes = [...series(100, (i) => 7_000 + i * 5), ...series(10, (i) => 7_495 - (i + 1) * 30)];
    const r = evaluateMarketRegime(fromCloses(closes))!;
    expect(r.regime).toBe("CAUTIOUS");
    expect(r.drawdown60Pct).toBeGreaterThanOrEqual(3.5);
    expect(r.drawdown60Pct).toBeLessThan(8);
  });

  it("BEARISH: di bawah EMA50 dengan EMA20 < EMA50 (turun bertahap)", () => {
    const closes = [...series(80, () => 7_000), ...series(40, (i) => 7_000 - (i + 1) * 12)];
    const r = evaluateMarketRegime(fromCloses(closes))!;
    expect(r.close).toBeLessThan(r.ema50);
    expect(r.ema20).toBeLessThan(r.ema50);
    expect(r.drawdown60Pct).toBeLessThanOrEqual(14);
    expect(r.regime).toBe("BEARISH");
  });

  it("CRASH: drawdown > 14% dari high 60 hari, atau turun > 7% dalam 5 hari", () => {
    const dd = [...series(90, (i) => 7_000 + i * 3), ...series(15, (i) => 7_270 - (i + 1) * 75)];
    expect(evaluateMarketRegime(fromCloses(dd))!.regime).toBe("CRASH");
    const fast = [...series(100, (i) => 7_000 + i * 3), ...series(5, (i) => 7_297 * (1 - 0.017 * (i + 1)))];
    const r = evaluateMarketRegime(fromCloses(fast))!;
    expect(r.return5Pct).toBeLessThan(-7);
    expect(r.regime).toBe("CRASH");
  });

  it("bar < 50 → null", () => {
    expect(evaluateMarketRegime(fromCloses(series(49, () => 7_000)))).toBeNull();
  });
});
