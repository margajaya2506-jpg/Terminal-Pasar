"use client";

import { useCallback, useState } from "react";
import { AreaChart, Bot, Boxes, CandlestickChart, ChevronDown, FlaskConical, History, Layers, Orbit, Plus, Triangle, Users, Zap } from "lucide-react";
import { useAiAnalystStore } from "@/store/useAiAnalystStore";
import type { CycleLayerKey, CycleLayerState, SmcLayerKey, SmcLayerState } from "@/store/useChartStore";
import { Badge } from "@/components/ui/Badge";
import { CHART_INTERVALS, MARKET_META, type Asset, type ChartInterval } from "@/data/mockMarketData";
import { SoundButton, SoundPopover } from "./SoundControl";
import { cn } from "@/lib/cn";
import { formatPct, formatPrice, trendClass } from "@/lib/format";

export type ChartStyle = "candles" | "area";

export interface ChartToggles {
  cone: boolean;
  autoSetup: boolean;
}

interface ChartToolbarProps {
  symbol: string;
  asset?: Asset;
  interval: ChartInterval;
  chartStyle: ChartStyle;
  toggles: ChartToggles;
  compareCount: number;
  indicatorCount: number;
  onOpenSearch: () => void;
  onOpenCompare: () => void;
  onOpenIndicators: () => void;
  onIntervalChange: (iv: ChartInterval) => void;
  onChartStyleChange: (style: ChartStyle) => void;
  onToggle: (key: keyof ChartToggles) => void;
  backtestOpen?: boolean;
  onToggleBacktest?: () => void;
  replayActive?: boolean;
  onToggleReplay?: () => void;
  /** Khusus saham IDX: buka Kalkulator Bandar (broker summary manual). */
  onOpenBandar?: () => void;
  /** Full Cycle Map (DCL · HCL · WCL · 4YCL): tombol Cycles + chip layer. */
  cycles?: {
    enabled: boolean;
    /** `false` di timeframe intraday (hanya 1D & 1W). */
    available: boolean;
    layers: CycleLayerState;
    onToggle: () => void;
    onToggleLayer: (layer: CycleLayerKey) => void;
  };
  /** SMC Structure Lab (v1.5): tombol SMC + chip layer, aktif di semua timeframe. */
  smc?: {
    enabled: boolean;
    layers: SmcLayerState;
    onToggle: () => void;
    onToggleLayer: (layer: SmcLayerKey) => void;
  };
}

const SMC_LAYER_CHIPS = [
  { key: "structure", label: "BOS/CHoCH", title: "Market structure: Break of Structure & Change of Character (close candle)" },
  { key: "fvg", label: "FVG", title: "Fair Value Gap aktif (belum dimitigasi di 50% / CE)" },
  { key: "ob", label: "OB", title: "Order Block aktif dari candle pemecah struktur ber-displacement" },
  { key: "pd", label: "P/D", title: "Premium / Discount dealing range 40 bar + zona OTE" },
] as const satisfies readonly { key: SmcLayerKey; label: string; title: string }[];

const CYCLE_LAYER_CHIPS = [
  { key: "dcl", label: "DCL", title: "Daily Cycle Low, Half Cycle Low, dan proyeksi DCL berikutnya (khusus 1D)" },
  { key: "wcl", label: "WCL", title: "Pita Weekly Cycle Low historis dan proyeksi WCL berikutnya" },
  { key: "fourYear", label: "4YCL", title: "Fase 4-Year Cycle: Bull ~3 tahun dan Bear ~1 tahun (estimasi edukatif)" },
  { key: "moon", label: "Moon", title: "Fase Bulan (New Moon & Full Moon · Jean Meeus) untuk riset siklikal objektif" },
] as const satisfies readonly { key: CycleLayerKey; label: string; title: string }[];

function ToolButton({
  active,
  onClick,
  children,
  title,
  disabled,
  testId,
}: {
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  title?: string;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      className={cn(
        "flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50",
        active ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

const Divider = () => <span className="mx-1 h-5 w-px shrink-0 bg-line" />;
const Count = ({ n }: { n: number }) =>
  n > 0 ? <span className="num rounded-sm bg-accent px-1 text-[10px] leading-4 text-white">{n}</span> : null;

export function ChartToolbar(props: ChartToolbarProps) {
  const { symbol, asset, interval, chartStyle, toggles } = props;
  const [soundOpen, setSoundOpen] = useState(false);
  const closeSound = useCallback(() => setSoundOpen(false), []);

  return (
    <div className="relative z-40 shrink-0">
      <div className="scrollbar-thin flex h-11 items-center gap-1 overflow-x-auto border-b border-line bg-panel px-2">
        <button
          type="button"
          onClick={props.onOpenSearch}
          className="flex h-8 shrink-0 items-center gap-2 rounded-md px-2 hover:bg-hover"
          title="Ganti simbol (Ctrl+K)"
        >
          <span className="num text-sm font-semibold text-fg">{symbol}</span>
          {asset && <Badge>{MARKET_META[asset.market].badge}</Badge>}
          {asset && (
            <span className="num hidden text-xs text-fg sm:inline">
              {formatPrice(asset, asset.last)} <span className={trendClass(asset.changePct)}>{formatPct(asset.changePct)}</span>
            </span>
          )}
          <ChevronDown className="h-3.5 w-3.5 text-muted" />
        </button>

        <ToolButton onClick={props.onOpenCompare} active={props.compareCount > 0} title="Bandingkan hingga 3 simbol (skala %)">
          <Plus className="h-3.5 w-3.5" /> Compare <Count n={props.compareCount} />
        </ToolButton>

        <Divider />

        <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Interval">
          {CHART_INTERVALS.map((iv) => (
            <button
              key={iv}
              type="button"
              aria-pressed={iv === interval}
              onClick={() => props.onIntervalChange(iv)}
              className={cn(
                "num h-7 min-w-8 rounded-md px-1.5 text-xs transition-colors",
                iv === interval ? "bg-accent-soft font-semibold text-accent" : "text-muted hover:bg-hover hover:text-fg",
              )}
            >
              {iv}
            </button>
          ))}
        </div>

        <Divider />

        <div className="flex shrink-0 items-center rounded-md border border-line p-0.5" role="group" aria-label="Tipe chart">
          {(
            [
              { id: "candles", label: "Candles", Icon: CandlestickChart },
              { id: "area", label: "Area", Icon: AreaChart },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={chartStyle === id}
              onClick={() => props.onChartStyleChange(id)}
              className={cn("flex h-6 items-center gap-1 rounded-sm px-2 text-xs", chartStyle === id ? "bg-hover text-fg" : "text-muted hover:text-fg")}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <ToolButton active={toggles.cone} onClick={() => props.onToggle("cone")} title="20-Bar Probability Cone (P95/P84/P50/P16/P05)">
          <Triangle className="h-3.5 w-3.5 rotate-90" /> Cone
        </ToolButton>
        <ToolButton active={props.indicatorCount > 0} onClick={props.onOpenIndicators} title="Indikator teknikal">
          <Layers className="h-3.5 w-3.5" /> Indicators <Count n={props.indicatorCount} />
        </ToolButton>
        <ToolButton active={toggles.autoSetup} onClick={() => props.onToggle("autoSetup")} title="Triple-Barrier Auto Setup: Entry / Stop loss / Target 1">
          <Zap className="h-3.5 w-3.5" /> Auto Setup
        </ToolButton>
        {props.cycles && (
          <>
            <ToolButton
              active={props.cycles.enabled && props.cycles.available}
              onClick={props.cycles.onToggle}
              disabled={!props.cycles.available}
              testId="cycles-button"
              title={props.cycles.available ? "Full Cycle Map: DCL · HCL · WCL · 4YCL (estimasi siklikal edukatif)" : "Hanya tersedia di 1D & 1W"}
            >
              <Orbit className="h-3.5 w-3.5" /> Cycles
            </ToolButton>
            {props.cycles.enabled && props.cycles.available && (
              <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-line p-0.5" data-testid="cycle-layer-chips">
                {CYCLE_LAYER_CHIPS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    title={c.title}
                    aria-pressed={props.cycles!.layers[c.key]}
                    data-testid={`cycle-chip-${c.key}`}
                    onClick={() => props.cycles!.onToggleLayer(c.key)}
                    className={cn("num h-6 rounded-sm px-1.5 text-[11px]", props.cycles!.layers[c.key] ? "bg-accent-soft text-accent" : "text-muted hover:text-fg")}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {props.smc && (
          <>
            <ToolButton
              active={props.smc.enabled}
              onClick={props.smc.onToggle}
              testId="smc-button"
              title="SMC Structure Lab: BOS/CHoCH · FVG · Order Block · Premium/Discount (deteksi deterministik untuk riset)"
            >
              <Boxes className="h-3.5 w-3.5" /> SMC
            </ToolButton>
            {props.smc.enabled && (
              <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-line p-0.5" data-testid="smc-layer-chips">
                {SMC_LAYER_CHIPS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    title={c.title}
                    aria-pressed={props.smc!.layers[c.key]}
                    data-testid={`smc-chip-${c.key}`}
                    onClick={() => props.smc!.onToggleLayer(c.key)}
                    className={cn("num h-6 rounded-sm px-1.5 text-[11px]", props.smc!.layers[c.key] ? "bg-accent-soft text-accent" : "text-muted hover:text-fg")}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {props.onToggleBacktest && (
          <ToolButton active={props.backtestOpen} onClick={props.onToggleBacktest} title="Strategy Backtester (simulasi win/loss)">
            <FlaskConical className="h-3.5 w-3.5" /> Backtest
          </ToolButton>
        )}
        {props.onToggleReplay && (
          <ToolButton active={props.replayActive} onClick={props.onToggleReplay} title="Bar Replay + paper trading manual">
            <History className="h-3.5 w-3.5" /> Replay
          </ToolButton>
        )}
        {props.onOpenBandar && (
          <ToolButton onClick={props.onOpenBandar} title="Kalkulator Bandar (broker summary manual)">
            <Users className="h-3.5 w-3.5" /> Bandar
          </ToolButton>
        )}
        <ToolButton onClick={() => useAiAnalystStore.getState().openModal("asset", asset ? `${asset.market}:${asset.symbol}` : null)} title="AI Analyst: ringkasan riset & pembaca laporan keuangan">
          <Bot className="h-3.5 w-3.5" /> AI Analyst
        </ToolButton>
        <span className="ml-auto" />
        <SoundButton open={soundOpen} onToggle={() => setSoundOpen((o) => !o)} />
      </div>
      {/* Di luar baris yang bisa di-scroll agar popover tidak terpotong overflow. */}
      {soundOpen && <SoundPopover onClose={closeSound} />}
    </div>
  );
}
