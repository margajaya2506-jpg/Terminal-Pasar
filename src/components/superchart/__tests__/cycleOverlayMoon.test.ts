import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { OhlcBar } from "@/data/types";
import { analyzeFullCycleMap } from "@/lib/quant/cycleTracker";
import { computeLunarEvents } from "@/lib/quant/lunarCycle";
import { CycleOverlay, FULL_MOON_COLOR, NEW_MOON_COLOR, type CycleLayers } from "../CycleOverlay";
import type { ChartEngine } from "../ChartCanvas";

const DAY = 86_400;
const T0 = Date.parse("2024-01-01T00:00:00Z") / 1000;
const bars: OhlcBar[] = Array.from({ length: 120 }, (_, i) => {
  const c = 100 + 10 * Math.sin(i / 7) + i * 0.05;
  return { time: T0 + i * DAY, open: c, high: c + 1, low: c - 1, close: c, volume: 10 };
});
/**
 * Meniru Lightweight Charts v5: `logicalToCoordinate` mengembalikan 0 bila indeks bukan bilangan bulat
 * (pemeriksaan isInteger di LWC v5), sumber bug v1.4 yang menumpuk semua marker Moon di x = 0.
 */
const lwcLogical = (scale: number) => (l: number) => (Number.isInteger(l) ? 10 + l * scale : 0);
/** Engine tiruan: 120 bar terakhir + 30 hari proyeksi muat di 750 px; pane harga 750×400. */
const engine = {
  chart: {
    paneSize: () => ({ width: 750, height: 400 }),
    timeScale: () => ({ logicalToCoordinate: lwcLogical(5), subscribeVisibleLogicalRangeChange() {}, unsubscribeVisibleLogicalRangeChange() {} }),
    chartElement: () => null,
  },
  price: { priceToCoordinate: (p: number) => 300 - p },
} as unknown as ChartEngine;
const map = analyzeFullCycleMap(bars, "1D", "CRYPTO")!;
const lunarEvents = computeLunarEvents(bars[0].time, bars[bars.length - 1].time, 35);
const render = (layers: CycleLayers, events = lunarEvents) => renderToStaticMarkup(createElement(CycleOverlay, { engine, bars, map, layers, lunarEvents: events }));
const ON: CycleLayers = { dcl: true, wcl: true, fourYear: true, moon: true };

describe("CycleOverlay layer Moon", () => {
  it("cycle-layer-moon hanya dirender saat layers.moon === true dan ada event", () => {
    expect(render({ ...ON, moon: false })).not.toContain('data-testid="cycle-layer-moon"');
    expect(render(ON)).toContain('data-testid="cycle-layer-moon"');
    expect(render(ON, [])).not.toContain('data-testid="cycle-layer-moon"');
    expect(renderToStaticMarkup(createElement(CycleOverlay, { engine, bars, map, layers: ON }))).not.toContain("cycle-layer-moon");
  });

  it("marker: garis putus-putus 2 4 / opacity 0.28, warna indigo (New) & kuning-emas (Full), proyeksi 0.65", () => {
    const html = render(ON);
    const markers = html.match(/data-testid="cycle-moon-marker"[^>]*>/g) ?? [];
    expect(markers.length).toBe(lunarEvents.length);
    expect(html).toContain('data-kind="NEW_MOON"');
    expect(html).toContain('data-kind="FULL_MOON"');
    expect(markers.some((m) => m.includes('data-projected="true"') && m.includes('opacity="0.65"'))).toBe(true);
    expect(markers.some((m) => m.includes('data-projected="false"') && m.includes('opacity="1"'))).toBe(true);
    expect(html).toContain(`stroke="${NEW_MOON_COLOR}" stroke-opacity="0.28" stroke-dasharray="2 4"`);
    expect(html).toContain(`stroke="${FULL_MOON_COLOR}" stroke-opacity="0.28" stroke-dasharray="2 4"`);
    expect(html).toMatch(/data-testid="cycle-moon-icon" cx="[\d.]+" cy="38" r="4.5" fill="rgb\(30, 27, 75\)" stroke="rgb\(129, 140, 248\)"/);
    expect(html).toMatch(/data-testid="cycle-moon-icon" cx="[\d.]+" cy="38" r="4.5" fill="rgb\(250, 204, 21\)"/);
  });

  it("tetap di main pane: ukuran pane 0, clipPath, pointer-events-none", () => {
    const html = render(ON);
    expect(html).toContain('class="pointer-events-none absolute top-0 left-0 z-[3]" style="width:750px;height:400px"');
    expect(html).toMatch(/<clipPath id="cycle-clip-750x400"><rect x="0" y="0" width="750" height="400"><\/rect><\/clipPath>/);
  });

  it("anti-overlap ikon ≥ 20 px saat event berdekatan di layar", () => {
    const squeezed = {
      ...engine,
      chart: { ...engine.chart, timeScale: () => ({ logicalToCoordinate: lwcLogical(0.5), subscribeVisibleLogicalRangeChange() {}, unsubscribeVisibleLogicalRangeChange() {} }) },
    } as unknown as ChartEngine;
    const html = renderToStaticMarkup(createElement(CycleOverlay, { engine: squeezed, bars, map, layers: ON, lunarEvents }));
    const xs = [...html.matchAll(/data-testid="cycle-moon-icon" cx="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(xs.length).toBeLessThan(lunarEvents.length);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(20);
  });

  it("regresi v1.4.1: marker Moon tersebar di x berbeda (tidak menumpuk di x = 0) walau waktu fase berupa pecahan bar", () => {
    const html = render(ON);
    const lineXs = [...html.matchAll(/data-testid="cycle-moon-marker"[^>]*><line x1="([\d.-]+)"/g)].map((m) => Number(m[1]));
    expect(lineXs.length).toBe(lunarEvents.length);
    expect(new Set(lineXs.map((x) => x.toFixed(3))).size).toBe(lineXs.length);
    expect(lineXs.every((x) => x > 10)).toBe(true);
    // posisi = interpolasi linier antar-bar: cocok dengan 10 + logical × 5
    const first = lunarEvents.find((e) => e.time > bars[0].time)!;
    const logical = (first.time - bars[0].time) / DAY;
    expect(lineXs[lunarEvents.indexOf(first)]).toBeCloseTo(10 + logical * 5, 6);
    const icons = [...html.matchAll(/data-testid="cycle-moon-icon" cx="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(icons.length).toBeGreaterThan(3);
    expect(icons.every((x) => x > 10)).toBe(true);
  });

  it("regresi v1.4.1: proyeksi DCL & pita WCL/4YCL juga memakai indeks bulat (tidak jatuh ke x = 0)", () => {
    const html = render(ON);
    const proj = html.match(/data-testid="cycle-dcl-projection"><rect x="([\d.-]+)"/);
    expect(proj).not.toBeNull();
    expect(Number(proj![1])).toBeGreaterThan(10);
  });
});
