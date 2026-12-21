import type { FetchLike } from "@/lib/market/http";

/** Konteks yang diterima setiap adapter feed publik. */
export interface AdapterContext {
  fetchImpl: FetchLike;
  signal: AbortSignal;
  nowMs: number;
  env: Record<string, string | undefined>;
}

/**
 * Adapter mengambil data dari feed publik lalu MENGGABUNGKAN ke dataset cadangan.
 * Mengembalikan null bila adapter tidak aktif (mis. API key belum diisi); melempar error bila gagal.
 * Untuk menambah sumber (mis. Nasdaq untuk Earnings/IPO), buat adapter baru dengan bentuk yang sama
 * lalu daftarkan di `macroService.ts`.
 */
export type MacroAdapter<T> = { id: string; run: (base: T, ctx: AdapterContext) => Promise<T | null> };
