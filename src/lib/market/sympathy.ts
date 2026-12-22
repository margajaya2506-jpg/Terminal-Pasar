/**
 * Sympathy Screener (leader–laggard) untuk grup saham BEI. Pure TypeScript.
 * Leader = kenaikan tertinggi di grup dengan %Chg ≥ +2%. Laggard = anggota lain yang tertinggal ≥ 1,5 pp
 * dari leader, tidak jatuh parah (%Chg ≥ −1,5%), dan belum melebihi leader.
 * Ini observasi korelasi grup, bukan jaminan ikut naik.
 */
import type { SympathyGroup } from "@/data/sympathyGroups";

export const LEADER_MIN_CHANGE = 2.0;
export const LAGGARD_MIN_GAP = 1.5;
export const LAGGARD_MIN_CHANGE = -1.5;

export interface SympathyAsset {
  symbol: string;
  changePct: number;
  last?: number;
  /** Asal harga: live quote atau EOD. */
  source?: "live" | "eod";
}

export interface SympathyLaggard extends SympathyAsset {
  lagGapPct: number;
}

export interface SympathyPlay {
  group: SympathyGroup;
  /** Anggota yang punya data harga, urut %Chg tertinggi. */
  members: SympathyAsset[];
  leader: SympathyAsset | null;
  laggards: SympathyLaggard[];
  /** Simbol grup yang tidak punya data harga. */
  missing: string[];
  note: string;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

export function computeSympathyPlays(assets: readonly SympathyAsset[] | Record<string, SympathyAsset>, groups: readonly SympathyGroup[]): SympathyPlay[] {
  const bySymbol = new Map<string, SympathyAsset>(
    (Array.isArray(assets) ? (assets as SympathyAsset[]) : Object.values(assets as Record<string, SympathyAsset>)).map((a) => [a.symbol.toUpperCase(), a]),
  );
  return groups.map((group) => {
    const members = group.symbols
      .map((s) => bySymbol.get(s.toUpperCase()))
      .filter((a): a is SympathyAsset => !!a && Number.isFinite(a.changePct))
      .sort((a, b) => b.changePct - a.changePct);
    const missing = group.symbols.filter((s) => !bySymbol.has(s.toUpperCase()));
    const top = members[0];
    if (!top || top.changePct < LEADER_MIN_CHANGE) {
      return { group, members, leader: null, laggards: [], missing, note: "Belum ada leader aktif" };
    }
    const laggards = members
      .slice(1)
      .filter((m) => m.changePct < top.changePct && m.changePct >= LAGGARD_MIN_CHANGE && top.changePct - m.changePct >= LAGGARD_MIN_GAP)
      .map((m) => ({ ...m, lagGapPct: r2(top.changePct - m.changePct) }));
    return {
      group,
      members,
      leader: top,
      laggards,
      missing,
      note: laggards.length ? `${laggards.length} laggard tertinggal dari ${top.symbol}` : `${top.symbol} memimpin, belum ada laggard yang memenuhi syarat`,
    };
  });
}
