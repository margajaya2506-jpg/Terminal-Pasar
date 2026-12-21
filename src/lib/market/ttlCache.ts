/**
 * Cache in-memory sederhana dengan TTL + dedupe request yang sedang berjalan.
 * Hidup selama proses server Node berjalan (per instance).
 */
export class TTLCache<V> {
  private store = new Map<string, { value: V; expiresAt: number }>();
  private inflight = new Map<string, Promise<V>>();

  constructor(private readonly now: () => number = Date.now) {}

  get(key: string): V | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt <= this.now()) {
      this.store.delete(key);
      return undefined;
    }
    return hit.value;
  }

  set(key: string, value: V, ttlMs: number) {
    this.store.set(key, { value, expiresAt: this.now() + ttlMs });
  }

  has(key: string) {
    return this.get(key) !== undefined;
  }

  delete(key: string) {
    this.store.delete(key);
  }

  clear() {
    this.store.clear();
    this.inflight.clear();
  }

  get size() {
    return this.store.size;
  }

  /**
   * Ambil dari cache, atau jalankan `loader` sekali saja walau dipanggil bersamaan.
   * Hasil loader yang gagal (throw) tidak disimpan.
   */
  async getOrLoad(key: string, ttlMs: number, loader: () => Promise<V>): Promise<V> {
    const cached = this.get(key);
    if (cached !== undefined) return cached;
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const p = loader()
      .then((value) => {
        this.set(key, value, ttlMs);
        return value;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }
}
