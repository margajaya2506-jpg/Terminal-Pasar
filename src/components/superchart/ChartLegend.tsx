"use client";

import { Eye, EyeOff, Lock, Unlock, X } from "lucide-react";
import type { SetupProgress } from "@/lib/quant/adaptiveSetup";
import { Badge } from "@/components/ui/Badge";
import type { OhlcBar } from "@/data/types";
import { cn } from "@/lib/cn";
import { formatCompact, formatPct, formatPrice, trendClass } from "@/lib/format";

export interface LegendChip {
  id: string;
  label: string;
  color?: string;
  hidden?: boolean;
  /** Tanpa aksi sembunyikan (mis. preview). */
  static?: boolean;
  note?: string;
  onToggle?: () => void;
  onRemove?: () => void;
}

interface ChartLegendProps {
  symbol: string;
  interval: string;
  decimals: number;
  status: "live" | "mock" | "unavailable" | null;
  loading: boolean;
  bar: OhlcBar | null;
  prevClose: number | null;
  chips: LegendChip[];
  /** WebSocket candle live (crypto) sedang terhubung. */
  streaming?: boolean;
  /** Sedang memuat histori lama (geser mentok kiri). */
  historyLoading?: boolean;
  /** Info batas histori provider, mis. "Batas histori 1m Yahoo". */
  historyNote?: string | null;
  /** Mode Bar Replay aktif. */
  replay?: boolean;
  /** Pemilih cepat gaya Auto Setup (tampil saat Auto Setup aktif). */
  setupMode?: { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void };
  /** Pemilih arah Auto Setup: Auto / LONG / SHORT. */
  setupBias?: { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void };
  /** Badge Multi-Timeframe, mis. "ALIGNED · HTF 1H LONG". */
  mtf?: { tone: "up" | "warn" | "neutral"; text: string; title: string };
  /** Status gate keputusan + aliran uang (saat Auto Setup aktif). */
  decision?: { status: "LAYAK" | "TUNGGU" | "HINDARI"; title: string; moneyFlow: { status: "AKUMULASI" | "NETRAL" | "DISTRIBUSI"; score: number } | null };
  /** Saham IDX: tandai bahwa Auto mengikuti aturan LONG-only BEI. */
  longOnlyHint?: boolean;
  /** Teks HUD saat bias otomatis SHORT di saham BEI: kotak posisi tidak digambar. */
  longOnlyWait?: string;
  /** HUD Multi-Cycle (DCL · WCL · 4YCL) di 1D/1W. */
  cycleHud?: { key: string; text: string; title: string; alert: boolean }[];
  /** Tombol Kunci Rencana + status live terhadap rencana terkunci. */
  setupLock?: { locked: boolean; disabled?: boolean; title: string; onToggle: () => void; progress?: SetupProgress | null };
}

/** Legend mengambang kiri atas: SYMBOL · INTERVAL, status, OHLCV & %Chg (ikut crosshair), chip aktif. */
export function ChartLegend({ symbol, interval, decimals, status, loading, bar, prevClose, chips, streaming, historyLoading, historyNote, replay, setupMode, setupBias, mtf, decision, longOnlyHint, longOnlyWait, cycleHud, setupLock }: ChartLegendProps) {
  const fmt = (v: number) => formatPrice({ decimals }, v);
  const chg = bar && prevClose ? ((bar.close - prevClose) / prevClose) * 100 : null;
  return (
    <div className="pointer-events-none absolute top-2 left-3 z-20 max-w-[calc(100%-6rem)] space-y-1 text-[11px]" data-testid="chart-legend">
      <div className="flex flex-wrap items-center gap-2">
        <span className="num font-semibold text-fg">{symbol}</span>
        <span className="text-subtle">·</span>
        <span className="num text-muted">{interval}</span>
        {status && (
          <Badge tone={status === "live" ? "up" : status === "unavailable" ? "down" : "neutral"}>
            {status === "live" ? "LIVE" : status === "unavailable" ? "NO DATA" : "MOCK"}
          </Badge>
        )}
        {streaming && (
          <span data-testid="stream-badge">
            <Badge tone="up">STREAM</Badge>
          </span>
        )}
        {replay && (
          <span data-testid="replay-badge">
            <Badge tone="warn">REPLAY</Badge>
          </span>
        )}
        {loading && <span className="text-subtle">memuat…</span>}
        {historyLoading && (
          <span className="text-subtle" data-testid="history-loading">
            memuat histori lama…
          </span>
        )}
        {!historyLoading && historyNote && (
          <span className="text-subtle" data-testid="history-note">
            {historyNote}
          </span>
        )}
      </div>
      {bar ? (
        <div className="num flex flex-wrap gap-x-2 text-muted" data-testid="chart-ohlc">
          <span>O <span className="text-fg">{fmt(bar.open)}</span></span>
          <span>H <span className="text-fg">{fmt(bar.high)}</span></span>
          <span>L <span className="text-fg">{fmt(bar.low)}</span></span>
          <span>C <span className={trendClass(bar.close - bar.open)}>{fmt(bar.close)}</span></span>
          <span>Vol <span className="text-fg">{formatCompact(bar.volume)}</span></span>
          {chg !== null && <span className={trendClass(chg)}>{formatPct(chg)}</span>}
        </div>
      ) : (
        !loading && <div className="text-subtle">Tidak ada data untuk rentang ini.</div>
      )}
      {cycleHud && cycleHud.length > 0 && (
        <div className="flex flex-wrap items-center gap-1" data-testid="cycle-hud">
          {cycleHud.map((p) => (
            <span
              key={p.key}
              title={p.title}
              data-testid={`cycle-pill-${p.key}`}
              data-alert={p.alert ? "true" : "false"}
              className={cn(
                "num pointer-events-auto cursor-help rounded-sm border px-1.5 py-px text-[10px]",
                p.alert ? "border-accent bg-accent-soft font-semibold text-accent" : "border-line bg-panel/90 text-muted",
              )}
            >
              {p.text}
            </span>
          ))}
        </div>
      )}
      {(setupMode || setupBias || mtf) && (
        <div className="pointer-events-auto flex flex-wrap items-center gap-1">
          {setupMode && <Segmented label="Gaya Auto Setup" testId="setup-mode" control={setupMode} />}
          {setupBias && (
            <Segmented
              label="Arah Auto Setup"
              testId="setup-bias"
              control={setupBias}
              toneOf={(v) => (v === "LONG" ? "text-up" : v === "SHORT" ? "text-down" : "text-accent")}
              titleOf={longOnlyHint ? (v) => (v === "AUTO" ? LONG_ONLY_TITLE : v === "SHORT" ? "Saham BEI tidak bisa short di pasar reguler; level SHORT hanya untuk analisis (gate: HINDARI)." : undefined) : undefined}
            />
          )}
          {setupLock && (
            <button
              type="button"
              onClick={setupLock.onToggle}
              disabled={setupLock.disabled}
              title={setupLock.title}
              aria-pressed={setupLock.locked}
              data-testid="setup-lock"
              data-locked={setupLock.locked ? "true" : "false"}
              className={cn(
                "flex items-center gap-1 rounded-sm border px-1.5 py-px text-[10px] backdrop-blur-sm disabled:cursor-not-allowed disabled:opacity-50",
                setupLock.locked ? "border-accent bg-accent-soft font-semibold text-accent" : "border-line bg-panel/90 text-muted hover:text-fg",
              )}
            >
              {setupLock.locked ? <Lock className="size-3" aria-hidden /> : <Unlock className="size-3" aria-hidden />}
              {setupLock.locked ? "Terkunci · Buka" : "Kunci"}
            </button>
          )}
          {setupLock?.locked && setupLock.progress && <ProgressBadge progress={setupLock.progress} />}
          {longOnlyWait && (
            <span title="Bias otomatis SHORT: saham BEI tidak bisa short di pasar reguler, jadi kotak posisi tidak digambar. Pilih SHORT manual bila ingin melihat level untuk analisis." data-testid="long-only-wait" className="cursor-help rounded-sm border border-warn/50 bg-panel/90 px-1 py-px text-[10px] font-semibold text-warn">
              {longOnlyWait}
            </span>
          )}
          {longOnlyHint && (
            <span title={LONG_ONLY_TITLE} data-testid="long-only-hint" className="cursor-help rounded-sm border border-line bg-panel/90 px-1 py-px text-[10px] text-muted">
              BEI · LONG-only
            </span>
          )}
          {mtf && (
            <span title={mtf.title} data-testid="mtf-badge" data-tone={mtf.tone} className="cursor-help">
              <Badge tone={mtf.tone}>{mtf.text}</Badge>
            </span>
          )}
          {decision && (
            <span title={decision.title} data-testid="decision-badge" data-status={decision.status} className="cursor-help">
              <Badge tone={decision.status === "LAYAK" ? "up" : decision.status === "TUNGGU" ? "warn" : "down"}>{decision.status}</Badge>
            </span>
          )}
          {decision?.moneyFlow && (
            <span title={`Aliran uang harian (skor ${decision.moneyFlow.score}/100)`} data-testid="money-flow-badge" data-status={decision.moneyFlow.status} className="cursor-help">
              <Badge tone={decision.moneyFlow.status === "AKUMULASI" ? "up" : decision.moneyFlow.status === "DISTRIBUSI" ? "down" : "neutral"}>{decision.moneyFlow.status}</Badge>
            </span>
          )}
        </div>
      )}
      {chips.length > 0 && (
        <div className="pointer-events-auto flex flex-wrap gap-1" data-testid="legend-chips">
          {chips.map((c) => (
            <span
              key={c.id}
              className={cn(
                "flex items-center gap-1 rounded-sm border border-line bg-panel/90 px-1.5 py-px text-[10px] text-fg backdrop-blur-sm",
                c.hidden && "opacity-50",
              )}
              title={c.note}
            >
              {c.color && <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />}
              <span className="num">{c.label}</span>
              {c.note && <span className="text-subtle">{c.note}</span>}
              {!c.static && c.onToggle && (
                <button type="button" onClick={c.onToggle} aria-label={`${c.hidden ? "Tampilkan" : "Sembunyikan"} ${c.label}`} className="text-subtle hover:text-fg">
                  {c.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                </button>
              )}
              {c.onRemove && (
                <button type="button" onClick={c.onRemove} aria-label={`Hapus ${c.label}`} className="text-subtle hover:text-down">
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const LONG_ONLY_TITLE = "Saham BEI: mode Auto mengikuti aturan LONG-only. Bias SHORT otomatis hanya penanda downtrend; gate keputusan menandainya HINDARI.";

function Segmented({
  label,
  testId,
  control,
  toneOf,
  titleOf,
}: {
  label: string;
  testId: string;
  control: { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void };
  toneOf?: (v: string) => string;
  titleOf?: (v: string) => string | undefined;
}) {
  return (
    <div className="flex w-fit items-center gap-0.5 rounded-sm border border-line bg-panel/90 p-0.5 backdrop-blur-sm" role="group" aria-label={label} data-testid={testId}>
      {control.options.map((o) => {
        const on = control.value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            title={titleOf?.(o.value)}
            onClick={() => control.onChange(o.value)}
            className={cn("rounded-[3px] px-1.5 py-px text-[10px]", on ? cn("bg-accent-soft", toneOf ? toneOf(o.value) : "text-accent") : "text-muted hover:text-fg")}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const PROGRESS_TITLE: Record<SetupProgress["status"], string> = {
  ACTIVE: "Posisi rencana masih berjalan di antara Stop Loss dan Target 1",
  HIT_TP1: "Harga sudah menyentuh Target 1 rencana terkunci",
  HIT_TP2: "Harga sudah menyentuh Target 2 rencana terkunci",
  HIT_SL: "Harga sudah menyentuh Stop Loss rencana terkunci (bila SL dan TP tersentuh di candle yang sama, SL dihitung lebih dulu)",
};

/** Badge status live rencana terkunci: AKTIF ±x,x% · KENA TP1 · KENA TP2 · KENA SL. */
function ProgressBadge({ progress }: { progress: SetupProgress }) {
  const { status, unrealizedPct } = progress;
  const pct = `${unrealizedPct > 0 ? "+" : unrealizedPct < 0 ? "−" : ""}${Math.abs(unrealizedPct).toFixed(1).replace(".", ",")}%`;
  const text = status === "ACTIVE" ? `AKTIF ${pct}` : status === "HIT_TP1" ? "KENA TP1" : status === "HIT_TP2" ? "KENA TP2" : "KENA SL";
  const tone = status === "HIT_SL" || (status === "ACTIVE" && unrealizedPct < 0) ? "down" : status === "ACTIVE" && unrealizedPct === 0 ? "neutral" : "up";
  return (
    <span title={PROGRESS_TITLE[status]} data-testid="setup-progress" data-status={status} className={cn("cursor-help", status === "HIT_TP2" && "font-bold")}>
      <Badge tone={tone}>{text}</Badge>
    </span>
  );
}
