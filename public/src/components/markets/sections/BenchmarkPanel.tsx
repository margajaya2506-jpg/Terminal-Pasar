"use client";

import { useState } from "react";
import { ArrowUpRight, CandlestickChart, AreaChart, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { LightweightChart, type ChartSeriesType } from "@/components/charts/LightweightChart";
import { BENCHMARK_KEYS, BENCHMARK_LABELS, type Asset, type ChartInterval, type OhlcBar, type OhlcRange } from "@/data/mockMarketData";
import { useAssetMap } from "@/hooks/useMarketData";
import { useOhlc } from "@/hooks/useOhlc";
import { cn } from "@/lib/cn";
import { formatCompact, formatPct, formatPrice, trendClass } from "@/lib/format";
import type { SectionProps } from "./types";

export const BENCHMARK_TIMEFRAMES: { id: string; interval: ChartInterval; range: OhlcRange }[] = [
  { id: "1M", interval: "1D", range: "1M" },
  { id: "3M", interval: "1D", range: "3M" },
  { id: "6M", interval: "1D", range: "6M" },
  { id: "1Y", interval: "1D", range: "1Y" },
  { id: "5Y", interval: "1W", range: "5Y" },
  { id: "All", interval: "1W", range: "ALL" },
];

function BenchmarkCard({ asset, label, active, onClick }: { asset: Asset; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex min-w-0 flex-col items-start gap-0.5 bg-panel px-3 py-2.5 text-left transition-colors hover:bg-hover",
        active && "bg-hover shadow-[inset_0_-2px_0_var(--accent)]",
      )}
    >
      <span className="flex w-full items-center justify-between gap-1">
        <span className="truncate text-[11px] font-semibold text-muted">{label}</span>
        {asset.quoteSource === "mock" && <span className="h-1 w-1 shrink-0 rounded-full bg-subtle" title="Data cadangan" />}
      </span>
      <span className="num text-sm font-semibold text-fg">
        {formatPrice(asset, asset.last)}
        {asset.currency === "%" && "%"}
      </span>
      <span className={cn("num text-[11px]", trendClass(asset.changePct))}>{formatPct(asset.changePct)}</span>
    </button>
  );
}

export function BenchmarkPanel({ onSelect, onOpenChart }: SectionProps) {
  const assetMap = useAssetMap();
  const benchmarks = BENCHMARK_KEYS.map((k) => assetMap[k]).filter(Boolean);
  const [selectedKey, setSelectedKey] = useState<string>(BENCHMARK_KEYS[0]);
  const [tf, setTf] = useState("6M");
  const [type, setType] = useState<ChartSeriesType>("candles");
  const [hover, setHover] = useState<OhlcBar | null>(null);

  const asset = assetMap[selectedKey] ?? benchmarks[0];
  const timeframe = BENCHMARK_TIMEFRAMES.find((t) => t.id === tf) ?? BENCHMARK_TIMEFRAMES[2];
  const { data, loading, error } = useOhlc(asset.market, asset.symbol, timeframe.interval, timeframe.range);
  const bars = data && data.key === selectedKey ? data.bars : [];
  const shown = hover ?? bars.at(-1) ?? null;
  const label = BENCHMARK_LABELS[selectedKey] ?? asset.symbol;

  return (
    <div>
      <div className="grid grid-cols-2 gap-px border-b border-line bg-line @xl:grid-cols-5 @6xl:grid-cols-10">
        {benchmarks.map((a) => {
          const key = `${a.market}:${a.symbol}`;
          return (
            <BenchmarkCard
              key={key}
              asset={a}
              label={BENCHMARK_LABELS[key] ?? a.symbol}
              active={key === selectedKey}
              onClick={() => {
                setSelectedKey(key);
                setHover(null);
                onSelect(a);
              }}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-sm font-semibold text-fg">{label}</span>
          <span className="truncate text-[11px] text-muted">{asset.name}</span>
          {data && (
            <Badge tone={data.status === "live" ? "up" : "neutral"}>{data.status === "live" ? "LIVE" : "MOCK"}</Badge>
          )}
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-subtle" aria-label="Memuat chart" />}
        </div>
        <div className="num flex flex-wrap gap-x-2 text-[11px] text-muted" aria-live="polite" data-testid="ohlc-legend">
          {shown ? (
            <>
              <span>O <span className="text-fg">{formatPrice(asset, shown.open)}</span></span>
              <span>H <span className="text-fg">{formatPrice(asset, shown.high)}</span></span>
              <span>L <span className="text-fg">{formatPrice(asset, shown.low)}</span></span>
              <span>
                C <span className={trendClass(shown.close - shown.open)}>{formatPrice(asset, shown.close)}</span>
              </span>
              <span>Vol <span className="text-fg">{formatCompact(shown.volume)}</span></span>
            </>
          ) : (
            <span>{error ? `Gagal memuat: ${error}` : "Memuat data…"}</span>
          )}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-0.5" role="group" aria-label="Timeframe">
            {BENCHMARK_TIMEFRAMES.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={t.id === tf}
                onClick={() => setTf(t.id)}
                className={cn(
                  "num h-6 rounded-sm px-1.5 text-[11px]",
                  t.id === tf ? "bg-accent-soft font-semibold text-accent" : "text-muted hover:bg-hover hover:text-fg",
                )}
              >
                {t.id}
              </button>
            ))}
          </div>
          <div className="flex items-center rounded-md border border-line p-0.5" role="group" aria-label="Tipe grafik">
            {(
              [
                { id: "candles", label: "Candles", Icon: CandlestickChart },
                { id: "area", label: "Area", Icon: AreaChart },
              ] as const
            ).map(({ id, label: l, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={type === id}
                onClick={() => setType(id)}
                className={cn("flex h-5 items-center gap-1 rounded-sm px-1.5 text-[11px]", type === id ? "bg-hover text-fg" : "text-muted hover:text-fg")}
              >
                <Icon className="h-3 w-3" /> {l}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onOpenChart(asset)}
            className="flex h-6 items-center gap-1 rounded-md border border-line-strong px-2 text-[11px] font-medium text-fg hover:border-accent hover:text-accent"
          >
            Open {asset.symbol} in Supercharts <ArrowUpRight className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div className="px-1 pb-1">
        <LightweightChart
          bars={bars}
          type={type}
          height={300}
          decimals={asset.decimals}
          onCrosshairBar={setHover}
        />
      </div>
    </div>
  );
}
