"use client";

import { useState } from "react";
import { ALL_SECTORS } from "@/lib/market/screener";
import { getMarketScope, type Asset, type MarketScopeId } from "@/data/mockMarketData";
import { MarketRegimeBanner } from "./MarketRegimeBanner";
import { MarketSectionRenderer } from "./MarketSectionRenderer";
import { ScopePills } from "./ScopePills";
import { SympathyPanel } from "./sections/SympathyPanel";
import { NewsSentimentPanel } from "./sections/NewsSentimentPanel";
import { TerminalFooter } from "./TerminalFooter";

interface MarketsViewProps {
  scope: MarketScopeId;
  activeKey: string;
  onScopeChange: (scope: MarketScopeId) => void;
  onSelect: (asset: Asset) => void;
  onOpenChart: (asset: Asset) => void;
  onOpenSuperchart: () => void;
}

export function MarketsView({ scope, activeKey, onScopeChange, onSelect, onOpenChart, onOpenSuperchart }: MarketsViewProps) {
  const current = getMarketScope(scope);
  // Filter sektor diingat per scope.
  const [sectorByScope, setSectorByScope] = useState<Partial<Record<MarketScopeId, string>>>({});
  const sector = sectorByScope[scope] ?? ALL_SECTORS;
  const setSector = (s: string) => setSectorByScope((prev) => ({ ...prev, [scope]: s }));

  return (
    <div className="@container mx-auto flex w-full max-w-[1600px] flex-col gap-4 p-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight text-fg">Markets, everywhere</h1>
        <p className="text-xs text-muted">{current.description}</p>
      </div>

      <ScopePills active={scope} onChange={onScopeChange} />

      {(scope === "ALL" || scope === "IDX") && <MarketRegimeBanner />}

      <div key={scope} className="grid grid-cols-1 gap-3 @3xl:grid-cols-6">
        {current.sections.map((section) => (
          <MarketSectionRenderer
            key={section.id}
            section={section}
            activeKey={activeKey}
            sector={sector}
            onSectorChange={setSector}
            onSelect={onSelect}
            onOpenChart={onOpenChart}
            onScopeChange={onScopeChange}
          />
        ))}
      </div>

      {(scope === "ALL" || scope === "IDX") && <SympathyPanel onSelect={onSelect} onOpenChart={onOpenChart} />}
      {(scope === "ALL" || scope === "IDX" || scope === "US") && <NewsSentimentPanel scope={scope} activeKey={activeKey ?? null} onSelect={onSelect} />}

      <TerminalFooter currentScope={scope} onScopeChange={onScopeChange} onOpenSuperchart={onOpenSuperchart} />
    </div>
  );
}
