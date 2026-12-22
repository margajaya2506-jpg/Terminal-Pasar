import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Store drawing tiruan: SSR membaca snapshot awal Zustand, jadi state diatur lewat mock.
const state = { docs: {} as Record<string, unknown>, tool: "cursor", magnet: false, hidden: false, locked: false, selectedId: null as string | null };
vi.mock("@/store/useDrawingStore", () => ({
  useDrawingStore: (sel: (s: typeof state) => unknown) => sel(state),
  newDrawingId: () => "test-id",
}));

const { DrawingOverlay } = await import("../DrawingOverlay");

// Engine minimal: overlay hanya butuh ukuran pane saat render pertama.
const engine = {
  chart: { paneSize: () => ({ width: 800, height: 400 }), timeScale: () => ({ logicalToCoordinate: () => null, coordinateToLogical: () => null }) },
  price: { priceToCoordinate: () => null, coordinateToPrice: () => null },
} as unknown as import("../ChartCanvas").ChartEngine;

const render = () => renderToStaticMarkup(createElement(DrawingOverlay, { engine, bars: [], assetKey: "IDX:BBCA", decimals: 0 }));
const layerClass = (html: string) => /data-testid="drawing-layer"[^>]*class="([^"]*)"/.exec(html)?.[1] ?? "";
const svgPointer = (html: string) => /<svg[^>]*style="[^"]*pointer-events:\s*([a-z]+)/.exec(html)?.[1];

describe("DrawingOverlay pointer-events (regresi drag & wheel zoom)", () => {
  beforeEach(() => {
    state.tool = "cursor";
    state.locked = false;
  });

  it("mode cursor: wrapper pointer-events-none dan SVG pointer-events none, sehingga drag/zoom sampai ke chart", () => {
    const html = render();
    expect(layerClass(html).split(" ")).toContain("pointer-events-none");
    expect(svgPointer(html)).toBe("none");
  });

  it("tool menggambar aktif: SVG pointer-events all, wrapper tetap pointer-events-none", () => {
    state.tool = "trend";
    const html = render();
    expect(svgPointer(html)).toBe("all");
    expect(layerClass(html).split(" ")).toContain("pointer-events-none");
  });

  it("shape terpilih di mode cursor: handle & toolbar konteks muncul, wrapper & SVG tetap pointer-events none", () => {
    state.docs = { "IDX:BBCA": { drawings: [{ id: "t1", type: "trend", points: [{ time: 1, price: 100 }, { time: 2, price: 110 }], createdAt: 0 }], past: [], future: [] } };
    state.selectedId = "t1";
    // Engine dengan koordinat agar shape ter-render.
    const html = renderToStaticMarkup(
      createElement(DrawingOverlay, {
        engine: {
          chart: { paneSize: () => ({ width: 800, height: 400 }), timeScale: () => ({ logicalToCoordinate: (l: number) => 10 + l * 10, coordinateToLogical: () => null }) },
          price: { priceToCoordinate: (p: number) => 300 - p, coordinateToPrice: () => null },
        } as unknown as import("../ChartCanvas").ChartEngine,
        bars: [
          { time: 1, open: 1, high: 1, low: 1, close: 1, volume: 1 },
          { time: 2, open: 1, high: 1, low: 1, close: 1, volume: 1 },
        ],
        assetKey: "IDX:BBCA",
        decimals: 0,
      }),
    );
    expect(svgPointer(html)).toBe("none");
    expect(layerClass(html).split(" ")).toContain("pointer-events-none");
    expect(html.match(/data-handle="/g)?.length).toBe(2);
    expect(html).toMatch(/data-testid="drawing-context-toolbar"[^>]*class="[^"]*pointer-events-auto/);
    for (const label of ["Warna Biru", "Warna Netral", "Ketebalan 3px", "Garis Dotted", "Hapus gambar"]) expect(html).toContain(`aria-label="${label}"`);
    expect(html).not.toContain('aria-label="Edit teks"');
    state.docs = {};
    state.selectedId = null;
  });

  it("tool aktif tetapi drawing terkunci: SVG kembali pointer-events none", () => {
    state.tool = "trend";
    state.locked = true;
    expect(svgPointer(render())).toBe("none");
  });
});
