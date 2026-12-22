"use client";

import { useMemo, useState } from "react";
import { CompareModal } from "@/components/modals/CompareModal";
import { IndicatorsModal } from "@/components/modals/IndicatorsModal";
import { REGISTRY_MAP } from "@/data/assetRegistry";
import { getQuantProfile, type Asset, type ChartInterval, type MarketCode, type OhlcRange } from "@/data/mockMarketData";
import { useOhlc, useOhlcMulti } from "@/hooks/useOhlc";
import { useQuant } from "@/hooks/useQuant";
import { INTERVAL_SECONDS } from "@/lib/market/intervals";
import { computeCone, type ConePoint } from "@/lib/quant/cone";
import { formatPct } from "@/lib/format";
import { INDICATOR_MAP } from "@/lib/ta/catalog";
import { INTERVAL_DEFAULT_RANGE, applyIntervalChange, applyRangePreset, isIntraday } from "@/lib/superchart/rangeInterval";
import { compareColor, useChartStore } from "@/store/useChartStore";
import type { BacktestResult } from "@/lib/backtest/types";
import { BacktestPanel } from "./BacktestPanel";
import { ChartCanvas, type CompareSeriesInput, type TradeMarker } from "./ChartCanvas";
import { ChartFooter } from "./ChartFooter";
import { ChartLegend, type LegendChip } from "./ChartLegend";
import { ChartToolbar, type ChartStyle } from "./ChartToolbar";
import { DrawingOverlay } from "./DrawingOverlay";
import { DrawingToolbar } from "./DrawingToolbar";

interface SuperchartViewProps {
  market: MarketCode;
  symbol: string;
  asset?: Asset;
  interval: ChartInterval;
  onIntervalChange: (iv: ChartInterval) => void;
  onOpenSearch: () => void;
}

export function SuperchartView({ market, symbol, asset, interval, onIntervalChange, onOpenSearch }: SuperchartViewProps) {
  const key = `${market}:${symbol}`;
  const [chartStyle, setChartStyle] = useState<ChartStyle>("candles");
  const [range, setRange] = useState<OhlcRange>(() => INTERVAL_DEFAULT_RANGE[interval]);
  const [resetToken, setResetToken] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const [backtestOpen, setBacktestOpen] = useState(false);
  const [backtest, setBacktest] = useState<BacktestResult | null>(null);
  const [markersOn, setMarkersOn] = useState(true);

  const chart = useChartStore();
  const toggles = { cone: chart.coneEnabled, autoSetup: chart.autoSetupEnabled };
  const quant = useQuant(market, symbol);
  const q = quant.data && quant.data.key === key ? quant.data : null;
  const main = useOhlc(market, symbol, interval, range);
  const compareKeys = chart.compare.map((c) => c.key);
  const compareData = useOhlcMulti(compareKeys, interval, range);

  const bars = main.data && main.data.key === key ? main.data.bars : [];
  // Ticker dinamis (mis. crypto) memakai desimal adaptif dari respons OHLC.
  const decimals = asset && !asset.dynamic ? asset.decimals : (main.data?.key === key ? main.data.decimals : undefined) ?? asset?.decimals ?? 2;
  const idx = hoverIndex !== null && hoverIndex >= 0 && hoverIndex < bars.length ? hoverIndex : bars.length - 1;
  const bar = bars[idx] ?? null;
  const prevClose = idx > 0 ? bars[idx - 1].close : null;

  const compareSeries: CompareSeriesInput[] = useMemo(
    () =>
      chart.compare.map((c, i) => ({
        key: c.key,
        label: REGISTRY_MAP[c.key]?.symbol ?? c.key.split(":")[1] ?? c.key,
        color: compareColor(i),
        hidden: c.hidden,
        bars: compareData[c.key]?.bars ?? [],
      })),
    [chart.compare, compareData],
  );

  // Auto Setup: level triple-barrier dari Quant Engine (ATR14 harian); selama memuat pakai profil cadangan.
  const autoSetup = useMemo(() => {
    if (!toggles.autoSetup) return null;
    return q?.profile.levels ?? getQuantProfile(key, asset?.last)?.levels ?? null;
  }, [toggles.autoSetup, q, key, asset?.last]);

  // Cone: dihitung dari bar aktif (mengikuti interval chart); cadangan cone harian dari endpoint quant.
  const cone = useMemo(() => {
    if (!toggles.cone) return null;
    const own = computeCone(bars, { stepSeconds: INTERVAL_SECONDS[interval] });
    if (own) return { points: own.points, up1s: own.summary.up1s, down1s: own.summary.down1s, source: "chart" as const };
    if (interval === "1D" && q && q.cone.length > 0) {
      return { points: q.cone as ConePoint[], up1s: q.cone20Pct.up1s, down1s: q.cone20Pct.down1s, source: "quant" as const };
    }
    return null;
  }, [toggles.cone, bars, interval, q]);

  const chips: LegendChip[] = [
    ...chart.activeIndicators
      .filter((id) => INDICATOR_MAP[id])
      .map((id) => ({
        id: `ind:${id}`,
        label: INDICATOR_MAP[id].short,
        hidden: chart.hiddenIndicators.includes(id),
        onToggle: () => chart.toggleIndicatorVisibility(id),
        onRemove: () => chart.removeIndicator(id),
      })),
    ...compareSeries.map((c) => ({
      id: `cmp:${c.key}`,
      label: c.label,
      color: c.color,
      hidden: c.hidden,
      onToggle: () => chart.toggleCompareVisibility(c.key),
      onRemove: () => chart.removeCompare(c.key),
    })),
    ...(toggles.autoSetup
      ? [
          {
            id: "setup",
            label: "⚡ Auto Setup",
            note: autoSetup ? (q ? `${q.profile.bias} · triple-barrier` : "memuat…") : "tidak ada profil",
            onRemove: () => chart.setFeature("autoSetup", false),
          },
        ]
      : []),
    ...(toggles.cone
      ? [
          {
            id: "cone",
            label: "Cone 20",
            note: cone ? `±1σ ${formatPct(cone.up1s, 1)} / ${formatPct(cone.down1s, 1)}` : "butuh ≥ 21 bar",
            onRemove: () => chart.setFeature("cone", false),
          },
        ]
      : []),
  ];

  const percentMode = chart.compare.some((c) => !c.hidden);

  // Marker BUY di candle entry, SELL di candle exit (dengan alasan keluar).
  const markers = useMemo<TradeMarker[] | null>(() => {
    if (!backtestOpen || !markersOn || !backtest) return null;
    return backtest.trades.flatMap((t) => [
      { time: t.entryTime, side: "BUY" as const, text: "BUY" },
      { time: t.exitTime, side: "SELL" as const, text: `SELL ${t.exitReason}` },
    ]);
  }, [backtestOpen, markersOn, backtest]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ChartToolbar
        symbol={symbol}
        asset={asset}
        interval={interval}
        chartStyle={chartStyle}
        toggles={toggles}
        compareCount={chart.compare.length}
        indicatorCount={chart.activeIndicators.length}
        onOpenSearch={onOpenSearch}
        onOpenCompare={() => setCompareOpen(true)}
        onOpenIndicators={() => setIndicatorsOpen(true)}
        onIntervalChange={(iv) => {
          const next = applyIntervalChange(iv, range);
          setRange(next.range);
          onIntervalChange(next.interval);
        }}
        onChartStyleChange={setChartStyle}
        onToggle={(k) => chart.toggleFeature(k)}
        backtestOpen={backtestOpen}
        onToggleBacktest={() => setBacktestOpen((o) => !o)}
      />
      <div className="flex min-h-0 flex-1">
        <DrawingToolbar assetKey={key} />
        <ChartCanvas
          dataKey={`${key}|${interval}|${range}`}
          bars={bars}
          decimals={decimals}
          chartStyle={chartStyle}
          intraday={isIntraday(interval)}
          indicators={chart.activeIndicators}
          hiddenIndicators={chart.hiddenIndicators}
          compare={compareSeries}
          logScale={chart.logScale}
          autoScale={chart.autoScale}
          resetToken={resetToken}
          autoSetup={autoSetup}
          cone={cone?.points ?? null}
          markers={markers}
          onHoverIndex={setHoverIndex}
        >
          {(engine, chartBars) => (
            <>
              <ChartLegend
                symbol={symbol}
                interval={interval}
                decimals={decimals}
                status={main.data?.key === key ? main.data.status : null}
                loading={main.loading}
                bar={bar}
                prevClose={prevClose}
                chips={chips}
              />
              <DrawingOverlay engine={engine} bars={chartBars} assetKey={key} decimals={decimals} />
            </>
          )}
        </ChartCanvas>
      </div>
      {backtestOpen && (
        <BacktestPanel
          bars={bars}
          market={market}
          decimals={decimals}
          currency={asset?.currency ?? ""}
          dataKey={`${key}|${interval}|${range}`}
          result={backtest}
          onResult={setBacktest}
          markersOn={markersOn}
          onToggleMarkers={() => setMarkersOn((m) => !m)}
          onClose={() => setBacktestOpen(false)}
        />
      )}
      <ChartFooter
        range={range}
        scale={{ log: chart.logScale, auto: chart.autoScale }}
        percentMode={percentMode}
        onRangeChange={(r) => {
          const next = applyRangePreset(r);
          setRange(next.range);
          if (next.interval !== interval) onIntervalChange(next.interval);
        }}
        onScaleChange={(s) => {
          chart.setLogScale(s.log);
          chart.setAutoScale(s.auto);
        }}
        onReset={() => {
          chart.resetScale();
          setResetToken((n) => n + 1);
        }}
      />
      <CompareModal open={compareOpen} onClose={() => setCompareOpen(false)} mainKey={key} />
      <IndicatorsModal open={indicatorsOpen} onClose={() => setIndicatorsOpen(false)} />
    </div>
  );
}
