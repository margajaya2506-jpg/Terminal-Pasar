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
