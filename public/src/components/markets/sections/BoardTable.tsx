import { assetKey } from "@/data/mockMarketData";
import { cn } from "@/lib/cn";
import { formatChange, formatPct, formatPrice, trendClass } from "@/lib/format";
import type { SectionProps } from "./types";

/** Papan kuotasi sederhana (komoditas, FX, obligasi). */
export function BoardTable({ assets, activeKey, onSelect }: SectionProps) {
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
          <th className="px-3 py-1.5 text-left font-medium">Symbol</th>
          <th className="px-3 py-1.5 text-left font-medium">Name</th>
          <th className="px-3 py-1.5 text-right font-medium">Last</th>
          <th className="px-3 py-1.5 text-right font-medium">Chg</th>
          <th className="px-3 py-1.5 text-right font-medium">Chg%</th>
        </tr>
      </thead>
      <tbody>
        {assets.map((a) => {
          const key = assetKey(a.market, a.symbol);
          return (
            <tr
              key={key}
              onClick={() => onSelect(a)}
              className={cn("cursor-pointer border-b border-line/60 last:border-0 hover:bg-hover", activeKey === key && "bg-hover")}
            >
              <td className="num px-3 py-1.5 font-semibold text-fg">{a.symbol}</td>
              <td className="max-w-[220px] truncate px-3 py-1.5 text-muted">{a.name}</td>
              <td className="num px-3 py-1.5 text-right text-fg">
                {formatPrice(a, a.last)}
                {a.currency === "%" && "%"}
              </td>
              <td className={cn("num px-3 py-1.5 text-right", trendClass(a.change))}>{formatChange(a, a.change)}</td>
              <td className={cn("num px-3 py-1.5 text-right", trendClass(a.changePct))}>{formatPct(a.changePct)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
