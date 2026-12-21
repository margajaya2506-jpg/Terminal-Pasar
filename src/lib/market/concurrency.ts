/**
 * Jalankan `fn` untuk setiap item dengan paling banyak `limit` tugas berjalan bersamaan.
 * Hasil berurutan sesuai input, berbentuk `PromiseSettledResult` (tidak pernah reject).
 * Jika `signal` sudah dibatalkan, item yang belum mulai langsung ditandai gagal.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
  signal?: AbortSignal,
): Promise<PromiseSettledResult<R>[]> {
  const results = new Array<PromiseSettledResult<R>>(items.length);
  const size = Math.max(1, Math.min(Math.floor(limit) || 1, items.length));
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const i = next++;
      if (signal?.aborted) {
        results[i] = { status: "rejected", reason: signal.reason ?? new Error("aborted") };
        continue;
      }
      try {
        results[i] = { status: "fulfilled", value: await fn(items[i], i) };
      } catch (reason) {
        results[i] = { status: "rejected", reason };
      }
    }
  }

  await Promise.all(Array.from({ length: items.length === 0 ? 0 : size }, worker));
  return results;
}
