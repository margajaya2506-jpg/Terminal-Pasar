/**
 * Penempatan indikator ke pane Lightweight Charts (pure, tanpa dependensi chart).
 *
 * Lightweight Charts v5 membuat pane baru di akhir bila `addSeries` diminta ke indeks pane yang belum ada.
 * Karena itu indikator harus ditambahkan berurutan menurut indeks pane (0 → 1 → 2 → 3), bukan menurut
 * urutan klik pengguna; kalau tidak, garis satu indikator bisa terpecah atau menumpuk di pane indikator lain.
 */
import type { IndicatorPane } from "@/lib/ta/catalog";

/** Urutan tetap sub-pane di bawah chart harga. */
export const SUB_PANES = ["rsi", "macd", "dss"] as const satisfies readonly Exclude<IndicatorPane, "overlay">[];

export interface PanePlacement<T> {
  output: T;
  paneIndex: number;
}

/**
 * Pasangkan tiap keluaran indikator dengan indeks pane-nya lalu urutkan menaik (stabil: urutan asli
 * dipertahankan di dalam pane yang sama). Overlay selalu pane 0; sub-pane aktif diberi 1, 2, 3 sesuai `SUB_PANES`.
 */
export function orderOutputsByPane<T extends { pane: IndicatorPane }>(outputs: readonly T[]): PanePlacement<T>[] {
  const activePanes = SUB_PANES.filter((p) => outputs.some((o) => o.pane === p));
  return outputs
    .map((output, order) => ({ output, order, paneIndex: output.pane === "overlay" ? 0 : 1 + activePanes.indexOf(output.pane) }))
    .sort((a, b) => a.paneIndex - b.paneIndex || a.order - b.order)
    .map(({ output, paneIndex }) => ({ output, paneIndex }));
}

/** Jumlah sub-pane aktif (untuk mengatur tinggi tiap sub-pane). */
export const activeSubPaneCount = (outputs: readonly { pane: IndicatorPane }[]) => SUB_PANES.filter((p) => outputs.some((o) => o.pane === p)).length;

/** Bobot chart harga utama terhadap satu sub-pane. */
export const MAIN_PANE_STRETCH = 3;
/** Bobot tiap sub-pane (identik agar RSI, MACD, dan DSS sama tinggi). */
export const SUB_PANE_STRETCH = 1;

/**
 * Stretch factor per pane (indeks 0 = chart harga). 0 sub-pane → [1]; 1 → [3, 1] (75/25);
 * 2 → [3, 1, 1] (60/20/20); 3 → [3, 1, 1, 1] (50/16,7/16,7/16,7). Semua sub-pane selalu sama bobotnya.
 */
export function paneStretchFactors(subPaneCount: number): number[] {
  const n = Math.max(0, Math.floor(Number.isFinite(subPaneCount) ? subPaneCount : 0));
  if (n === 0) return [1];
  return [MAIN_PANE_STRETCH, ...Array.from({ length: n }, () => SUB_PANE_STRETCH)];
}
