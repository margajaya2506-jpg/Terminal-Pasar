import { describe, expect, it, vi } from "vitest";
import { TTLCache } from "../ttlCache";

describe("TTLCache", () => {
  it("menyimpan nilai sampai TTL habis", () => {
    let now = 1_000;
    const c = new TTLCache<number>(() => now);
    c.set("a", 1, 25_000);
    expect(c.get("a")).toBe(1);
    now += 24_999;
    expect(c.get("a")).toBe(1);
    now += 1;
    expect(c.get("a")).toBeUndefined();
    expect(c.size).toBe(0);
  });

  it("getOrLoad memanggil loader sekali untuk permintaan bersamaan", async () => {
    const c = new TTLCache<string>(() => 0);
    let resolve!: (v: string) => void;
    const loader = vi.fn(() => new Promise<string>((r) => (resolve = r)));
    const p1 = c.getOrLoad("k", 1000, loader);
    const p2 = c.getOrLoad("k", 1000, loader);
    resolve("v");
    expect(await Promise.all([p1, p2])).toEqual(["v", "v"]);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(await c.getOrLoad("k", 1000, loader)).toBe("v");
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("hasil loader yang gagal tidak di-cache", async () => {
    const c = new TTLCache<string>(() => 0);
    await expect(c.getOrLoad("k", 1000, () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(c.has("k")).toBe(false);
    expect(await c.getOrLoad("k", 1000, async () => "ok")).toBe("ok");
  });
});
