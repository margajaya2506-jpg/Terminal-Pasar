"use client";

import type { ComponentType } from "react";
import type { Asset, MarketScopeId, MarketSection, MarketSectionKind, SectionSpan } from "@/data/types";
import { useAssetsByMarket } from "@/hooks/useMarketData";
import { Panel } from "@/components/ui/Panel";
import { cn } from "@/lib/cn";
import { BenchmarkPanel } from "./sections/BenchmarkPanel";
import { BoardTable } from "./sections/BoardTable";
import { BondYieldsPanel } from "./sections/BondYieldsPanel";
import { EarningsIpoPanel } from "./sections/EarningsIpoPanel";
import { EconomicCalendarPanel } from "./sections/EconomicCalendarPanel";
import { GlobalEconomyPanel } from "./sections/GlobalEconomyPanel";
import { InflationMapPanel } from "./sections/InflationMapPanel";
import { BreadthCard } from "./sections/BreadthCard";
import { CommoditiesBoard } from "./sections/CommoditiesBoard";
import { IndicesStrip } from "./sections/IndicesStrip";
import { MoversList } from "./sections/MoversList";
import { PulseCards } from "./sections/PulseCards";
import { QuantSetupsTable } from "./sections/QuantSetupsTable";
import { ScreenerTable } from "./sections/ScreenerTable";
import { SectorPills } from "./sections/SectorPills";
import { WorldBiggestTable } from "./sections/WorldBiggestTable";
import type { SectionProps } from "./sections/types";

/** Registry: tambah jenis seksi baru cukup di sini. */
const SECTION_COMPONENTS: Record<MarketSectionKind, ComponentType<SectionProps>> = {
  benchmarks: BenchmarkPanel,
  pulse: PulseCards,
  sectorFilter: SectorPills,
  commodities: CommoditiesBoard,
  worldBiggest: WorldBiggestTable,
  indices: IndicesStrip,
  breadth: BreadthCard,
  quantSetups: QuantSetupsTable,
  movers: MoversList,
  screener: ScreenerTable,
  board: BoardTable,
  bondYields: BondYieldsPanel,
  globalEconomy: GlobalEconomyPanel,
  inflationMap: InflationMapPanel,
  earningsIpo: EarningsIpoPanel,
  economicCalendar: EconomicCalendarPanel,
};

/** Seksi data macro (bukan daftar aset): header tanpa hitungan aset. */
const MACRO_KINDS: MarketSectionKind[] = ["bondYields", "globalEconomy", "inflationMap", "earningsIpo", "economicCalendar"];

const SPAN_CLASS: Record<SectionSpan, string> = {
  full: "@3xl:col-span-6",
  twoThirds: "@3xl:col-span-4",
  half: "@3xl:col-span-3",
  third: "@3xl:col-span-2",
};

/** Seksi yang tampil tanpa header panel. */
const BARE_KINDS: MarketSectionKind[] = ["sectorFilter"];

interface Props {
  section: MarketSection;
  activeKey: string;
  sector: string;
  onSectorChange: (sector: string) => void;
  onSelect: (asset: Asset) => void;
  onOpenChart: (asset: Asset) => void;
  onScopeChange: (scope: MarketScopeId) => void;
}

export function MarketSectionRenderer({ section, ...rest }: Props) {
  const Component = SECTION_COMPONENTS[section.kind];
  const assets = useAssetsByMarket(section.markets);
  const body = <Component section={section} assets={assets} {...rest} />;

  if (BARE_KINDS.includes(section.kind)) {
    return (
      <section id={`section-${section.id}`} aria-label={section.title} className={cn("col-span-1 scroll-mt-16 rounded-md border border-line bg-panel", SPAN_CLASS[section.span])}>
        {body}
      </section>
    );
  }

  return (
    <Panel
      id={`section-${section.id}`}
      title={section.title}
      subtitle={section.subtitle}
      className={cn("col-span-1 scroll-mt-16", SPAN_CLASS[section.span])}
      bodyClassName="overflow-hidden"
      actions={
        MACRO_KINDS.includes(section.kind) ? undefined : (
          <span className="num text-[10px] text-subtle">{assets.length > 0 ? `${assets.length} aset` : ""}</span>
        )
      }
    >
      {body}
    </Panel>
  );
}
