import { MARKET_BREADTH } from "@/data/mockMarketData";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/format";
import type { SectionProps } from "./types";

export function BreadthCard({ section, assets }: SectionProps) {
  const rows = (section.markets ?? [])
    .filter((m): m is keyof typeof MARKET_BREADTH => m in MARKET_BREADTH)
    .map((m) => MARKET_BREADTH[m]);

  return (
    <div className="divide-y divide-line">
      <p className="px-3 pt-2 text-[10px] text-subtle">Angka universe masih data contoh; baris “Terpantau” dari harga live.</p>
      {rows.map((b) => {
        const total = b.advancers + b.decliners + b.unchanged;
        const adv = (b.advancers / total) * 100;
        const dec = (b.decliners / total) * 100;
        return (
          <div key={b.market} className="space-y-2 px-3 py-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold text-fg">{b.market}</span>
              <span className="text-[10px] text-subtle">{b.label}</span>
            </div>
            <div className="flex h-1.5 overflow-hidden rounded-full bg-hover" aria-hidden>
              <div className="bg-up" style={{ width: `${adv}%` }} />
              <div className="bg-subtle/40" style={{ width: `${100 - adv - dec}%` }} />
              <div className="bg-down" style={{ width: `${dec}%` }} />
            </div>
            <div className="num grid grid-cols-3 text-[11px]">
              <span className="text-up">▲ {formatNumber(b.advancers, 0)}</span>
              <span className="text-center text-muted">■ {formatNumber(b.unchanged, 0)}</span>
              <span className="text-right text-down">▼ {formatNumber(b.decliners, 0)}</span>
            </div>
            <dl className="num grid grid-cols-3 gap-2 text-[10px] text-muted">
              <div>
                <dt className="text-subtle">New High</dt>
                <dd className="text-fg">{b.newHighs}</dd>
              </div>
              <div className="text-center">
                <dt className="text-subtle">New Low</dt>
                <dd className="text-fg">{b.newLows}</dd>
              </div>
              <div className="text-right">
                <dt className="text-subtle">&gt; MA50</dt>
                <dd className="text-fg">{formatNumber(b.aboveMa50Pct, 1)}%</dd>
              </div>
            </dl>
            <LiveTracked assets={assets.filter((a) => a.market === b.market)} />
          </div>
        );
      })}
    </div>
  );
}

/** Breadth simbol yang dipantau terminal, dihitung dari quote live/fallback. */
function LiveTracked({ assets }: { assets: SectionProps["assets"] }) {
  if (assets.length === 0) return null;
  const up = assets.filter((a) => a.changePct > 0).length;
  const down = assets.filter((a) => a.changePct < 0).length;
  const live = assets.filter((a) => a.quoteSource !== "mock").length;
  return (
    <div className="num flex items-center justify-between rounded-sm bg-panel-2 px-2 py-1 text-[10px] text-muted">
      <span>
        Terpantau <span className="text-fg">{assets.length}</span>:{" "}
        <span className="text-up">▲ {up}</span> <span className="text-down">▼ {down}</span>
      </span>
      <span className={cn(live === assets.length ? "text-up" : live > 0 ? "text-warn" : "text-subtle")}>
        {live}/{assets.length} live
      </span>
    </div>
  );
}
