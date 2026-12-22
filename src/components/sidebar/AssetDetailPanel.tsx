"use client";

import { ArrowUpRight, Bot, Brain, Loader2, Star } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { MARKET_META, getQuantProfile, type Asset, type QuantSubScores } from "@/data/mockMarketData";
import { useAsset } from "@/hooks/useMarketData";
import { useQuant } from "@/hooks/useQuant";
import { SUB_SCORE_LABEL } from "@/lib/quant/scoring";
import { cn } from "@/lib/cn";
import { formatChange, formatNumber, formatPct, formatPercentFromRatio, formatPrice, trendClass } from "@/lib/format";
import { useChartStore } from "@/store/useChartStore";
import { useTerminalStore } from "@/store/useTerminalStore";
import { useState } from "react";
import { BandarCalculatorModal } from "@/components/modals/BandarCalculatorModal";
import { useMarketRegime } from "@/hooks/useMarketRegime";
import { evaluateDecision } from "@/lib/quant/decisionGate";
import { DecisionCard } from "./DecisionCard";
import { PositionSizerCard } from "./PositionSizerCard";
import { FundamentalCard } from "./FundamentalCard";
import { useAiAnalystStore } from "@/store/useAiAnalystStore";

const SUB_SCORE_ORDER: (keyof QuantSubScores)[] = ["trend", "momentum", "volatility", "volume"];

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h4 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-subtle">{children}</h4>;
}

function ProbBar({ label, value, tone }: { label: string; value: number; tone: "accent" | "muted" }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted">{label}</span>
        <span className={cn("num font-semibold", tone === "accent" ? "text-accent" : "text-fg")}>
          {formatPercentFromRatio(value)}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-hover">
        <div
          className={cn("h-full rounded-full", tone === "accent" ? "bg-accent" : "bg-subtle")}
          style={{ width: `${Math.round(value * 100)}%` }}
        />
      </div>
    </div>
  );
}

export function AssetDetailPanel({ onOpenChart }: { onOpenChart: (asset: Asset) => void }) {
  const activeKey = useTerminalStore((s) => s.activeKey);
  const favorites = useTerminalStore((s) => s.favorites);
  const toggleFavorite = useTerminalStore((s) => s.toggleFavorite);
  const asset = useAsset(activeKey);
  const quant = useQuant(asset?.market, asset?.symbol);
  // Hasil engine dipakai hanya bila cocok dengan simbol aktif; selama memuat pakai profil cadangan.
  const q = quant.data && quant.data.key === activeKey ? quant.data : null;
  const profile = q?.profile ?? getQuantProfile(activeKey, asset?.last);
  // Auto Setup adaptif dari Supercharts (timeframe aktif) bila sedang tampil untuk simbol ini; selain itu Quant harian.
  const liveSetup = useChartStore((s) => (s.liveSetup && s.liveSetup.key === activeKey ? s.liveSetup : null));
  const liveLabel = liveSetup ? `Auto Setup ${liveSetup.interval} · ${liveSetup.mode}${liveSetup.lockedAt ? " · Terkunci" : ""}` : null;
  const [bandarOpen, setBandarOpen] = useState(false);
  const regime = useMarketRegime(asset?.market === "IDX");

  if (!asset) {
    return <div className="p-4 text-xs text-muted">Pilih simbol dari watchlist atau pencarian.</div>;
  }
  if (!profile) {
    // Ticker dinamis: belum ada profil cadangan, tunggu Quant Engine.
    return (
      <div className="space-y-2 p-4 text-xs" data-testid="quant-pending">
        <div className="flex items-center gap-2">
          <span className="num text-lg font-bold text-fg">{asset.symbol}</span>
          <Badge tone="accent">{MARKET_META[asset.market].badge}</Badge>
          {asset.dynamic && <Badge>EXT</Badge>}
        </div>
        <p className="truncate text-muted">{asset.name}</p>
        {asset.last > 0 && <p className="num text-base text-fg">{formatPrice(asset, asset.last)}</p>}
        <p className="text-muted">
          {quant.loading
            ? "Menghitung Quant Engine dari OHLC harian…"
            : "Quant Engine belum tersedia: histori harga belum cukup (min. 30 bar harian) atau provider tidak merespons."}
        </p>
        <button
          type="button"
          onClick={() => onOpenChart(asset)}
          className="flex h-7 items-center gap-1 rounded-md border border-line-strong px-2 text-xs font-medium text-fg hover:border-accent hover:text-accent"
        >
          <ArrowUpRight className="h-3.5 w-3.5" /> Chart
        </button>
        {liveSetup && <PositionSizerCard asset={asset} levels={liveSetup} sourceLabel={liveLabel ?? ""} />}
      </div>
    );
  }

  const fav = favorites.includes(activeKey);
  const { stats } = profile;
  const levels = liveSetup ?? profile.levels;
  // Money flow & ARA/ARB hanya dari OHLC harian live (data cadangan tidak dipakai untuk keputusan).
  const liveQuant = q?.status === "live" ? q : null;
  const moneyFlow = liveQuant?.moneyFlow ?? null;
  const decision = evaluateDecision({
    market: asset.market,
    setup: { bias: liveSetup?.bias ?? profile.bias, autoBias: liveSetup?.autoBias ?? profile.bias, entry: levels.entry, stopLoss: levels.stopLoss, target1: levels.target1 },
    mtfAlignment: liveSetup?.htf?.alignment ?? null,
    moneyFlow,
    araArb: liveQuant?.araArb ?? null,
    marketRegime: asset.market === "IDX" ? (regime.result?.regime ?? null) : null,
  });
  const pctFromEntry = (v: number) => ((v - levels.entry) / levels.entry) * 100;
  const edge = (profile.mlWinProb - profile.baseRate) * 100;
  const isLive = q?.status === "live";
  const sourceBadge = q ? (isLive ? "QUANT · OHLC" : "MOCK") : quant.loading ? null : "MOCK";
  const microText = q
    ? `${q.microstructure.lotSize ? `${formatNumber(q.microstructure.lotSize, 0)} ${q.microstructure.lotUnit}` : q.microstructure.lotUnit} · tick ${formatNumber(q.microstructure.tickSize, asset.decimals)}`
    : "—";

  return (
    <div className="space-y-4 p-3">
      {/* Header */}
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="num text-lg font-bold leading-none text-fg">{asset.symbol}</span>
              <Badge tone="accent">{MARKET_META[asset.market].badge}</Badge>
              <button
                type="button"
                onClick={() => toggleFavorite(activeKey)}
                aria-label={fav ? "Hapus dari favorit" : "Tambah ke favorit"}
                className={fav ? "text-warn" : "text-subtle hover:text-fg"}
              >
                <Star className={cn("h-3.5 w-3.5", fav && "fill-warn")} />
              </button>
            </div>
            <p className="mt-1 truncate text-xs text-fg" title={asset.name}>
              {asset.name}
            </p>
            <p className="truncate text-[11px] text-muted">{asset.sector}</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <button
              type="button"
              onClick={() => onOpenChart(asset)}
              className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-line-strong px-2 text-xs font-medium text-fg hover:border-accent hover:text-accent"
            >
              <ArrowUpRight className="h-3.5 w-3.5" /> Chart
            </button>
            <button
              type="button"
              onClick={() => useAiAnalystStore.getState().openModal("asset", activeKey)}
              data-testid="open-ai-analyst"
              title="Ringkasan riset AI untuk aset ini"
              className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-line-strong px-2 text-xs font-medium text-fg hover:border-accent hover:text-accent"
            >
              <Bot className="h-3.5 w-3.5" /> AI Analyst
            </button>
          </div>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="num text-2xl font-semibold text-fg">{formatPrice(asset, asset.last)}</span>
          <span className="text-[11px] text-subtle">{asset.currency}</span>
          <span className={cn("num text-xs", trendClass(asset.changePct))}>
            {formatChange(asset, asset.change)} ({formatPct(asset.changePct)})
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={profile.bias === "LONG" ? "up" : "down"}>
            {profile.pattern.code} · {profile.pattern.grade}
          </Badge>
          <Badge tone={profile.bias === "LONG" ? "up" : "down"}>{profile.bias}</Badge>
          {stats.quartile === 4 && <Badge tone="accent">Q4</Badge>}
          {quant.loading && !q ? (
            <span className="flex items-center gap-1 text-[10px] text-subtle" data-testid="quant-loading">
              <Loader2 className="h-3 w-3 animate-spin" /> menghitung…
            </span>
          ) : (
            sourceBadge && (
              <span data-testid="quant-source">
                <Badge tone={isLive ? "accent" : "neutral"}>{sourceBadge}</Badge>
              </span>
            )
          )}
        </div>
      </div>

      {/* ML Win Prob vs Base Rate */}
      <div className="space-y-2 rounded-md border border-line bg-panel-2 p-2.5">
        <ProbBar label="ML Win Prob" value={profile.mlWinProb} tone="accent" />
        <ProbBar label="Base Rate" value={profile.baseRate} tone="muted" />
        <p className="num text-[10px] text-subtle">
          Edge vs base rate:{" "}
          <span className={trendClass(edge)}>
            {edge >= 0 ? "+" : "−"}
            {formatNumber(Math.abs(edge), 1)} pp
          </span>
        </p>
      </div>

      {/* Quant brief */}
      <div>
        <SectionTitle>Quant brief</SectionTitle>
        <div className="flex gap-2 rounded-md border border-line bg-panel-2 p-2.5 text-[11px] leading-relaxed text-fg">
          <Brain className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
          <p>{profile.brief}</p>
        </div>
      </div>

      {/* Level cards */}
      {liveSetup && (
        <p className="-mb-2 text-[10px] text-subtle" data-testid="level-source">
          Level dari {liveLabel} · {liveSetup.bias}
          {liveSetup.biasOverridden ? " (manual)" : ""}
          {liveSetup.htf?.alignment && liveSetup.htf.bias && (
            <span className={liveSetup.htf.alignment === "ALIGNED" ? "text-up" : "text-warn"}>
              {" "}· {liveSetup.htf.alignment === "ALIGNED" ? "searah" : "berlawanan dengan"} HTF {liveSetup.htf.interval} {liveSetup.htf.bias}
            </span>
          )}
        </p>
      )}
      <div className={cn("grid gap-1.5", liveSetup ? "grid-cols-4" : "grid-cols-3")} data-testid="level-cards">
        {[
          { label: "Entry", value: levels.entry, tone: "text-fg", border: "border-line" },
          { label: "Stop loss", value: levels.stopLoss, tone: "text-down", border: "border-down/40" },
          { label: "Target 1", value: levels.target1, tone: "text-up", border: "border-up/40" },
          ...(liveSetup ? [{ label: "Target 2", value: liveSetup.target2, tone: "text-up", border: "border-up/40" }] : []),
        ].map((c) => (
          <div key={c.label} className={cn("rounded-md border bg-panel-2 px-2 py-1.5", c.border)}>
            <div className="text-[10px] text-subtle">{c.label}</div>
            <div className={cn("num text-[13px] font-semibold", c.tone)}>{formatPrice(asset, c.value)}</div>
            <div className="num text-[10px] text-muted">
              {c.label === "Entry" ? "—" : formatPct(pctFromEntry(c.value), 1)}
            </div>
          </div>
        ))}
      </div>

      <DecisionCard decision={decision} moneyFlow={moneyFlow} currency={asset.currency} sourceLabel={liveLabel ?? "Quant harian"} onOpenBandar={() => setBandarOpen(true)} combo={liveQuant?.combo ?? null} />

      <PositionSizerCard asset={asset} levels={levels} sourceLabel={liveLabel ?? "Quant harian"} />
      <FundamentalCard asset={asset} />
      <BandarCalculatorModal open={bandarOpen} onClose={() => setBandarOpen(false)} symbol={asset.symbol} currentPrice={asset.last > 0 ? asset.last : null} />

      {/* Key quant stats */}
      <div>
        <SectionTitle>Key quant stats</SectionTitle>
        <div className="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-line bg-line">
          {[
            { label: "Risk:Reward", value: `1 : ${formatNumber(stats.riskReward, 2)}` },
            { label: "Expected R", value: `${stats.expectedR >= 0 ? "+" : "−"}${formatNumber(Math.abs(stats.expectedR), 2)}R` },
            { label: "Score", value: `${stats.score}/100` },
            {
              label: "20B Cone",
              value: q && q.cone.length > 0 ? `${formatPct(q.cone20Pct.up1s, 1)} / ${formatPct(q.cone20Pct.down1s, 1)}` : "—",
            },
            { label: "Microstructure", value: microText },
            { label: "History span", value: q ? `${formatNumber(q.historyBars, 0)} bar` : "—" },
          ].map((s) => (
            <div key={s.label} className="bg-panel-2 px-2 py-1.5">
              <div className="text-[10px] text-subtle">{s.label}</div>
              <div className="num text-xs font-semibold text-fg">{s.value}</div>
            </div>
          ))}
          {SUB_SCORE_ORDER.map((k) => (
            <div key={k} className="col-span-3 flex items-center gap-2 bg-panel-2 px-2 py-1">
              <span className="w-20 text-[10px] text-muted">{SUB_SCORE_LABEL[k]}</span>
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-hover">
                <div className="h-full rounded-full bg-accent/80" style={{ width: `${stats.subScores[k]}%` }} />
              </div>
              <span className="num w-7 text-right text-[11px] text-fg">{stats.subScores[k]}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Backtest horizons */}
      <div>
        <SectionTitle>Backtest horizons</SectionTitle>
        <table className="w-full overflow-hidden rounded-md border border-line text-[11px]">
          <thead>
            <tr className="bg-panel-2 text-[10px] uppercase tracking-wider text-subtle">
              <th className="px-2 py-1 text-left font-medium">Hzn</th>
              <th className="px-2 py-1 text-right font-medium">Win</th>
              <th className="px-2 py-1 text-right font-medium">Avg</th>
              <th className="px-2 py-1 text-right font-medium">MaxDD</th>
              <th className="px-2 py-1 text-right font-medium">N</th>
            </tr>
          </thead>
          <tbody>
            {profile.backtest.map((b) => (
              <tr key={b.horizon} className="border-t border-line">
                <td className="num px-2 py-1 font-semibold text-fg">{b.horizon}</td>
                {b.samples > 0 ? (
                  <>
                    <td className="num px-2 py-1 text-right text-fg">{formatPercentFromRatio(b.winRate)}</td>
                    <td className={cn("num px-2 py-1 text-right", trendClass(b.avgReturnPct))}>{formatPct(b.avgReturnPct)}</td>
                    <td className="num px-2 py-1 text-right text-down">{formatPct(b.maxDrawdownPct)}</td>
                  </>
                ) : (
                  <td colSpan={3} className="px-2 py-1 text-right text-subtle">
                    —
                  </td>
                )}
                <td className="num px-2 py-1 text-right text-muted">{b.samples}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1.5 text-[10px] text-subtle">
          {q
            ? `Triple-barrier ${q.historyBars} bar OHLC harian${isLive ? "" : " (data cadangan)"}`
            : "Profil cadangan"}{" "}
          · bukan rekomendasi investasi.
        </p>
      </div>
    </div>
  );
}
