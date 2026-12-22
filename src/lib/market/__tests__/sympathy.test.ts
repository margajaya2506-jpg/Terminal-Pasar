import { describe, expect, it } from "vitest";
import { IDX_UNIVERSE } from "@/data/idxUniverse";
import { SYMPATHY_GROUPS, type SympathyGroup } from "@/data/sympathyGroups";
import { computeSympathyPlays } from "../sympathy";

const banks: SympathyGroup = { id: "big-banks", name: "Big Banks", symbols: ["BBCA", "BBRI", "BMRI", "BBNI", "BRIS"] };

describe("computeSympathyPlays", () => {
  it("leader = kenaikan tertinggi ≥ +2%; laggard tertinggal ≥ 1,5 pp, tidak jatuh < −1,5%", () => {
    const [p] = computeSympathyPlays(
      [
        { symbol: "BBRI", changePct: 3.2 },
        { symbol: "BBCA", changePct: 0.4 },
        { symbol: "BMRI", changePct: 2.1 }, // gap 1,1 → bukan laggard
        { symbol: "BBNI", changePct: -1.5 }, // batas bawah masih boleh
        { symbol: "BRIS", changePct: -2.4 }, // jatuh parah
      ],
      [banks],
    );
    expect(p.leader).toMatchObject({ symbol: "BBRI", changePct: 3.2 });
    expect(p.laggards.map((l) => [l.symbol, l.lagGapPct])).toEqual([
      ["BBCA", 2.8],
      ["BBNI", 4.7],
    ]);
    expect(p.members.map((m) => m.symbol)).toEqual(["BBRI", "BMRI", "BBCA", "BBNI", "BRIS"]);
    expect(p.note).toMatch(/2 laggard/);
  });

  it("grup tanpa leader aktif bila kenaikan tertinggi < +2%", () => {
    const [p] = computeSympathyPlays([{ symbol: "BBCA", changePct: 1.99 }, { symbol: "BBRI", changePct: -0.5 }], [banks]);
    expect(p.leader).toBeNull();
    expect(p.laggards).toEqual([]);
    expect(p.note).toBe("Belum ada leader aktif");
    expect(p.missing).toEqual(["BMRI", "BBNI", "BRIS"]);
  });

  it("leader tanpa laggard yang memenuhi syarat; menerima map per simbol", () => {
    const [p] = computeSympathyPlays({ BBCA: { symbol: "BBCA", changePct: 2.5 }, BBRI: { symbol: "BBRI", changePct: 2.0 } }, [banks]);
    expect(p.leader?.symbol).toBe("BBCA");
    expect(p.laggards).toEqual([]);
    expect(p.note).toMatch(/belum ada laggard/);
  });

  it("grup kurasi ≥ 8 grup dan semua anggotanya ada di universe EOD tanpa duplikat", () => {
    expect(SYMPATHY_GROUPS.length).toBeGreaterThanOrEqual(8);
    for (const g of SYMPATHY_GROUPS) for (const s of g.symbols) expect(IDX_UNIVERSE, s).toContain(s);
    expect(new Set(IDX_UNIVERSE).size).toBe(IDX_UNIVERSE.length);
    expect(IDX_UNIVERSE.length).toBeGreaterThanOrEqual(80);
    expect(IDX_UNIVERSE.length).toBeLessThanOrEqual(100);
    for (const s of IDX_UNIVERSE) expect(s).toMatch(/^[A-Z]{4}$/);
  });
});
