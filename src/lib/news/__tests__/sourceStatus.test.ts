import { describe, expect, it } from "vitest";
import { summarizeNewsSources } from "../sourceStatus";

describe("summarizeNewsSources", () => {
  const sources = [
    { name: "CNBC Indonesia · Market", ok: true },
    { name: "Kontan · Investasi", ok: false },
    { name: "Yahoo Finance · BBCA", ok: true },
  ];

  it("menghitung X/Y dan menulis tooltip berhasil + gagal", () => {
    const s = summarizeNewsSources(sources, ["Kontan · Investasi"]);
    expect(s.ok).toBe(2);
    expect(s.total).toBe(3);
    expect(s.failedNames).toEqual(["Kontan · Investasi"]);
    expect(s.title).toBe("Berhasil: CNBC Indonesia · Market, Yahoo Finance · BBCA\nGagal: Kontan · Investasi");
  });

  it("sourcesFailed kosong/lama diturunkan dari sources; semua sukses dan semua gagal", () => {
    expect(summarizeNewsSources(sources).failedNames).toEqual(["Kontan · Investasi"]);
    expect(summarizeNewsSources([{ name: "A", ok: true }], []).title).toBe("Berhasil: A\nSemua sumber berhasil dimuat");
    const down = summarizeNewsSources([{ name: "A", ok: false }, { name: "B", ok: false }]);
    expect(down.ok).toBe(0);
    expect(down.title).toBe("Berhasil: belum ada\nGagal: A, B");
  });
});
