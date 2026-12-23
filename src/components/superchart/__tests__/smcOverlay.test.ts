import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { OhlcBar } from "@/data/types";
import { analyzeSmcStructure } from "@/lib/quant/smcStructure";
import { FVG_BEAR_FILL, FVG_BULL_FILL, OB_BEAR_FILL, OB_BULL_FILL, SmcOverlay, type SmcLayers } from "../SmcOverlay";
import type { ChartEngine } from "../ChartCanvas";

/** Random walk deterministik (seed 13): menghasilkan BOS & CHoCH, FVG dan OB aktif di kedua arah. */
let seed = 13;
const rnd = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31);
const bars: OhlcBar[] = [];
let c = 100;
for (let i = 0; i < 120; i++) {
  const o = c;
  c = Math.max(5, c + (rnd() - 0.5) * 4 + (rnd() < 0.08 ? (rnd() - 0.5) * 14 : 0));
  bars.push({ time: 1_000_000_000 + i * 86_400, open: o, high: Math.max(o, c) + rnd() * 1.5, low: Math.min(o, c) - rnd() * 1.5, close: c, volume: 1 });
}
const analysis = analyzeSmcStructure(bars)!;

/** Seperti LWC v5: indeks pecahan → 0. Semua indeks yang diminta dicatat untuk diperiksa. */
const calls: number[] = [];
const engine = {
  chart: {
    paneSize: () => ({ width: 750, height: 400 }),
    timeScale: () => ({
      logicalToCoordinate: (l: number) => {
        calls.push(l);
        return Number.isInteger(l) ? 10 + l * 5 : 0;
      },
      subscribeVisibleLogicalRangeChange() {},
      unsubscribeVisibleLogicalRangeChange() {},
    }),
    chartElement: () => null,
  },
  price: { priceToCoordinate: (p: number) => 400 - (p - 60) * 4 },
} as unknown as ChartEngine;
const ON: SmcLayers = { structure: true, fvg: true, ob: true, pd: true };
const OFF: SmcLayers = { structure: false, fvg: false, ob: false, pd: false };
const render = (layers: SmcLayers, a = analysis) => renderToStaticMarkup(createElement(SmcOverlay, { engine, bars, analysis: a, layers }));
const count = (html: string, testId: string) => (html.match(new RegExp(`data-testid="${testId}"`, "g")) ?? []).length;

describe("SmcOverlay", () => {
  it("data uji punya struktur, FVG dan OB di kedua arah", () => {
    expect(analysis.structures.some((e) => e.kind === "BOS")).toBe(true);
    expect(analysis.structures.some((e) => e.kind === "CHoCH")).toBe(true);
    for (const d of ["BULLISH", "BEARISH"]) {
      expect(analysis.activeFvgs.some((z) => z.direction === d)).toBe(true);
      expect(analysis.activeObs.some((z) => z.direction === d)).toBe(true);
    }
  });

  it("tetap di main pane: ukuran pane 0, clipPath, pointer-events-none, z-[4]", () => {
    const html = render(ON);
    expect(html).toContain('class="pointer-events-none absolute top-0 left-0 z-[4]" style="width:750px;height:400px"');
    expect(html).toMatch(/<clipPath id="smc-clip-750x400"><rect x="0" y="0" width="750" height="400"><\/rect><\/clipPath>/);
    expect(html).toContain('clip-path="url(#smc-clip-750x400)"');
  });

  it("setiap layer dirender sesuai toggle", () => {
    const layers = ["structure", "fvg", "ob", "pd"] as const;
    expect(layers.map((k) => count(render(ON), `smc-layer-${k}`))).toEqual([1, 1, 1, 1]);
    expect(layers.map((k) => count(render(OFF), `smc-layer-${k}`))).toEqual([0, 0, 0, 0]);
    for (const k of layers) {
      const html = render({ ...OFF, [k]: true });
      expect(layers.map((x) => count(html, `smc-layer-${x}`))).toEqual(layers.map((x) => (x === k ? 1 : 0)));
    }
    expect(renderToStaticMarkup(createElement(SmcOverlay, { engine, bars, analysis: null, layers: ON }))).toBe("");
  });

  it("jumlah elemen sama dengan analisis: struktur, FVG aktif, OB aktif", () => {
    const html = render(ON);
    expect(count(html, "smc-structure-mark")).toBe(analysis.structures.length);
    expect(count(html, "smc-fvg-box")).toBe(analysis.activeFvgs.length);
    expect(count(html, "smc-ob-box")).toBe(analysis.activeObs.length);
    expect(count(html, "smc-pd-eq")).toBe(1);
    expect(count(html, "smc-pd-ote")).toBe(1);
  });

  it("warna & label: FVG hijau/merah, OB biru/oranye + OB+/OB-, BOS/CHoCH, Eq 50%, OTE", () => {
    const html = render(ON);
    expect(html).toContain(`fill="${FVG_BULL_FILL}"`);
    expect(html).toContain(`fill="${FVG_BEAR_FILL}"`);
    expect(html).toContain(`fill="${OB_BULL_FILL}"`);
    expect(html).toContain(`fill="${OB_BEAR_FILL}"`);
    expect(FVG_BULL_FILL).toBe("rgba(34, 197, 94, 0.14)");
    expect(FVG_BEAR_FILL).toBe("rgba(239, 68, 68, 0.14)");
    expect(OB_BULL_FILL).toBe("rgba(14, 165, 233, 0.16)");
    expect(OB_BEAR_FILL).toBe("rgba(249, 115, 22, 0.16)");
    expect(html).toContain(">OB+</text>");
    expect(html).toContain(">OB-</text>");
    expect(html).toContain(">FVG</text>");
    expect(html).toContain(">BOS</text>");
    expect(html).toContain(">CHoCH</text>");
    expect(html).toContain(">Eq 50%</text>");
    expect(html).toContain(">OTE</text>");
    expect(html).toMatch(/data-testid="smc-structure-mark" data-kind="(BOS|CHoCH)" data-direction="BULLISH"><line[^>]*stroke="rgb\(34, 197, 94\)"[^>]*stroke-dasharray="4 3"/);
    expect(html).toMatch(/data-testid="smc-structure-mark" data-kind="(BOS|CHoCH)" data-direction="BEARISH"><line[^>]*stroke="rgb\(239, 68, 68\)"/);
  });

  it("LWC v5 guard: logicalToCoordinate hanya menerima indeks bulat dan tidak ada koordinat x = 0 yang salah", () => {
    calls.length = 0;
    const html = render(ON);
    expect(calls.length).toBeGreaterThan(10);
    expect(calls.every((l) => Number.isInteger(l))).toBe(true);
    // Semua kotak/garis mulai dari bar asalnya (x = 10 + indeks × 5), bukan menumpuk di x = 0.
    const boxXs = [...html.matchAll(/data-testid="smc-(?:fvg|ob)-box" data-direction="\w+"><rect x="([\d.-]+)"/g)].map((m) => Number(m[1]));
    expect(boxXs.length).toBe(analysis.activeFvgs.length + analysis.activeObs.length);
    expect(boxXs.every((x) => x > 10)).toBe(true);
    const expected = [...analysis.activeFvgs, ...analysis.activeObs].map((z) => 10 + z.startIndex * 5).sort((a, b) => a - b);
    expect([...boxXs].sort((a, b) => a - b)).toEqual(expected);
    const lineX = [...html.matchAll(/data-testid="smc-structure-mark"[^>]*><line x1="([\d.-]+)" x2="([\d.-]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(lineX).toEqual(analysis.structures.map((e) => [10 + e.pivotIndex * 5, 10 + e.breakIndex * 5]));
    // Equilibrium mulai dari awal dealing range 40 bar
    expect(html).toMatch(new RegExp(`data-testid="smc-pd-eq"><line x1="${10 + (bars.length - 40) * 5}" x2="750"`));
  });

  it("kotak FVG/OB membentang sampai tepi kanan pane dan level harga sesuai zona", () => {
    const html = render({ ...OFF, ob: true });
    const z = analysis.activeObs[0];
    const x = 10 + z.startIndex * 5;
    const yTop = 400 - (z.top - 60) * 4;
    const h = (z.top - z.bottom) * 4;
    const m = html.match(new RegExp(`data-testid="smc-ob-box" data-direction="${z.direction}"><rect x="${x}" y="([\\d.-]+)" width="([\\d.-]+)" height="([\\d.-]+)"`))!;
    expect(m).not.toBeNull();
    expect(Number(m[1])).toBeCloseTo(yTop, 6);
    expect(Number(m[2])).toBeCloseTo(751 - x, 6);
    expect(Number(m[3])).toBeCloseTo(h, 6);
  });
});
