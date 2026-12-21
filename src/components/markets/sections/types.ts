import type { Asset, MarketScopeId, MarketSection } from "@/data/types";

export interface SectionProps {
  section: MarketSection;
  assets: Asset[];
  activeKey: string;
  onSelect: (asset: Asset) => void;
  /** Buka Superchart simbol ini. */
  onOpenChart: (asset: Asset) => void;
  /** Pindah scope Markets (mis. tombol "View all →"). */
  onScopeChange: (scope: MarketScopeId) => void;
  /** Filter sektor aktif untuk scope ini (`"ALL"` = semua). */
  sector: string;
  onSectorChange: (sector: string) => void;
}
