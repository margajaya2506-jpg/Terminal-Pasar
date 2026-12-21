import type { Asset } from "@/data/mockMarketData";
import { cn } from "@/lib/cn";
import { formatChange, formatPct, formatPrice, trendClass } from "@/lib/format";
import type { SectionProps } from "./types";

export function IndicesStrip({ assets, activeKey, onSelect }: SectionProps) {
  return (
    <div className="grid grid-cols-2 gap-px bg-line @xl:grid-cols-3 @4xl:grid-cols-5 @6xl:grid-cols-9">
      {assets.map((a: Asset) => {
        const key = `${a.market}:${a.symbol}`;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onSelect(a)}
            className={cn(
              "flex flex-col items-start gap-0.5 bg-panel px-3 py-2.5 text-left transition-colors hover:bg-hover",
              activeKey === key && "bg-hover",
            )}
          >
            <span className="num text-[11px] font-semibold text-muted">{a.symbol}</span>
            <span className="num text-sm font-semibold text-fg">{formatPrice(a, a.last)}</span>
            <span className={cn("num text-[11px]", trendClass(a.changePct))}>
              {formatChange(a, a.change)} ({formatPct(a.changePct)})
            </span>
          </button>
        );
      })}
    </div>
  );
}
