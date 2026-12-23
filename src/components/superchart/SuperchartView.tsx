"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CompareModal } from "@/components/modals/CompareModal";
import { IndicatorsModal } from "@/components/modals/IndicatorsModal";
import { REGISTRY_MAP } from "@/data/assetRegistry";
import { type Asset, type ChartInterval, type MarketCode, type OhlcRange } from "@/data/mockMarketData";
import type { OhlcBar, OhlcResponse } from "@/data/types";
import { useBinanceStream } from "@/hooks/useBinanceStream";
import { ohlcUrl, useOhlc, useOhlcMulti } from "@/hooks/useOhlc";
import { useQuant } from "@/hooks/useQuant";
import { INTERVAL_SECONDS, nextHistoryRange } from "@/lib/market/intervals";
import { defaultReplayStart } from "@/lib/replay/engine";
import { MAX_HISTORY_LOADS, applyLiveBars, mergeOlderBars, olderEndTime } from "@/lib/superchart/history";
import {
  SETUP_BIAS_LABEL,
  SETUP_MODE_LABEL,
  computeAdaptiveSetup,
  evaluateMtfAlignment,
  evaluateSetupProgress,
  sameSetup,
  type AdaptiveSetup,
  higherTimeframeFor,
  localBias,
  setupSummary,
  type SetupBiasOverride,
  type SetupModeOverride,
} from "@/lib/quant/adaptiveSetup";
import { computeCone, type ConePoint } from "@/lib/quant/cone";
import { formatPct } from "@/lib/format";
import { INDICATOR_MAP } from "@/lib/ta/catalog";
import { INTERVAL_DEFAULT_RANGE, applyIntervalChange, applyRangePreset, isIntraday } from "@/lib/superchart/rangeInterval";
import { compareColor, setupLockKey, useChartStore, type LockedSetup } from "@/store/useChartStore";
import { LONG_ONLY_WAIT_TEXT, isLongOnlyWait, replayProgressBars } from "@/lib/quant/setupPolicy";
import {
  analyzeFullCycleMap,
  assetClassForMarket,
  dclPillTitle,
  formatDclPill,
  formatFourYearPill,
  formatWclPill,
  fourYearPillTitle,
  wclPillTitle,
} from "@/lib/quant/cycleTracker";
import { CycleOverlay } from "./CycleOverlay";
import { computeLunarEvents, formatLunarPill, getLunarStatus, lunarPillTitle } from "@/lib/quant/lunarCycle";
import { analyzeSmcStructure, formatSmcPill, smcPillTitle } from "@/lib/quant/smcStructure";
import { triggerSound } from "@/store/useSoundStore";
import { createProgressTracker } from "@/lib/audio/soundFx";
import type { BacktestResult } from "@/lib/backtest/types";
import { BacktestPanel } from "./BacktestPanel";
import { ChartCanvas, type CompareSeriesInput, type TradeMarker } from "./ChartCanvas";
import { ChartFooter } from "./ChartFooter";
import { ChartLegend, type LegendChip } from "./ChartLegend";
import { ChartToolbar, type ChartStyle } from "./ChartToolbar";
import { DrawingOverlay } from "./DrawingOverlay";
import { SetupOverlay } from "./SetupOverlay";
import { SmcOverlay } from "./SmcOverlay";
import { DrawingToolbar } from "./DrawingToolbar";
import { ReplayPanel } from "./ReplayPanel";
import { BandarCalculatorModal } from "@/components/modals/BandarCalculatorModal";
import { useMarketRegime } from "@/hooks/useMarketRegime";
import { evaluateDecision } from "@/lib/quant/decisionGate";

/** Histori lama Binance yang sudah dimuat untuk satu simbol/interval/range. */
interface OlderHistory {
  base: string;
  bars: OhlcBar[];
  loads: number;
  loading: boolean;
  exhausted: boolean;
  note: string | null;
}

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
  // Range disimpan bersama interval asalnya: bila interval berubah dari luar (URL, deep link, tombol back),
  // range lama yang tidak cocok (mis. 5D di chart 1D = 5 bar) diganti range default interval baru.
  const [rangeState, setRangeState] = useState<{ interval: ChartInterval; range: OhlcRange }>(() => ({ interval, range: INTERVAL_DEFAULT_RANGE[interval] }));
  const range = rangeState.interval === interval ? rangeState.range : applyIntervalChange(interval, rangeState.range).range;
  const [resetToken, setResetToken] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const [backtestOpen, setBacktestOpen] = useState(false);
  const [backtest, setBacktest] = useState<BacktestResult | null>(null);
  const [markersOn, setMarkersOn] = useState(true);
  /** Range yang dinaikkan otomatis saat histori Yahoo dimuat ke kiri (berlaku untuk `base` tertentu saja). */
  const [autoRange, setAutoRange] = useState<{ base: string; range: OhlcRange; note: string | null } | null>(null);
  const [older, setOlder] = useState<OlderHistory | null>(null);
  const [replay, setReplay] = useState<{ base: string; index: number } | null>(null);
  const [replayMarkers, setReplayMarkers] = useState<TradeMarker[] | null>(null);
  // Kunci rencana khusus Bar Replay: terpisah dari `chart.lockedSetups` agar lock live tidak tercampur data historis.
  const [replayLockState, setReplayLockState] = useState<{ base: string; setup: LockedSetup } | null>(null);

  const chart = useChartStore();
  const toggles = { cone: chart.coneEnabled, autoSetup: chart.autoSetupEnabled };
  const quant = useQuant(market, symbol);
  const q = quant.data && quant.data.key === key ? quant.data : null;
  // `viewKey` = pilihan pengguna (simbol/interval/range). Berubah → chart di-fit ulang dan histori tambahan dibuang.
  const viewKey = `${key}|${interval}|${range}`;
  const auto = autoRange && autoRange.base === viewKey ? autoRange : null;
  const fetchRange = auto?.range ?? range;
  const main = useOhlc(market, symbol, interval, fetchRange);
  const compareKeys = chart.compare.map((c) => c.key);
  const compareData = useOhlcMulti(compareKeys, interval, range);
  const replayActive = replay !== null && replay.base === viewKey;
  const hist = older && older.base === viewKey ? older : null;

  const mainData: OhlcResponse | null = main.data && main.data.key === key ? main.data : null;
  const isLive = mainData?.status === "live";
  const isBinance = mainData?.source === "binance";
  const providerSymbol = asset?.providerSymbol ?? (market === "CRYPTO" ? symbol : null);
  const stream = useBinanceStream(providerSymbol, interval, market === "CRYPTO" && isLive && isBinance && !replayActive);

  const baseBars = useMemo(() => mergeOlderBars(mainData?.bars ?? [], hist?.bars ?? []), [mainData, hist?.bars]);
  const bars = useMemo(() => (replayActive ? baseBars : applyLiveBars(baseBars, stream.closed, stream.bar)), [baseBars, stream.closed, stream.bar, replayActive]);
  const replayIndex = replayActive ? Math.min(replay.index, bars.length - 1) : -1;
  const displayBars = useMemo(() => (replayActive ? bars.slice(0, replayIndex + 1) : bars), [bars, replayActive, replayIndex]);

  // Simbol/interval/range berganti → replay & histori tambahan untuk data lama ditinggalkan.
  useEffect(() => {
    setReplay((r) => (r && r.base !== viewKey ? null : r));
    setReplayMarkers(null);
  }, [viewKey]);
  // Ticker dinamis (mis. crypto) memakai desimal adaptif dari respons OHLC.
  const decimals = asset && !asset.dynamic ? asset.decimals : (main.data?.key === key ? main.data.decimals : undefined) ?? asset?.decimals ?? 2;
  const idx = hoverIndex !== null && hoverIndex >= 0 && hoverIndex < displayBars.length ? hoverIndex : displayBars.length - 1;
  const bar = displayBars[idx] ?? null;
  const prevClose = idx > 0 ? displayBars[idx - 1].close : null;

  // ---- Auto-load histori lama saat chart digeser mentok kiri ----
  const olderAbort = useRef<AbortController | null>(null);
  useEffect(() => () => olderAbort.current?.abort(), [viewKey]);
  const loadOlder = () => {
    if (replayActive || !mainData || !isLive || bars.length === 0 || main.loading) return;
    if (isBinance) {
      const cur: OlderHistory = hist ?? { base: viewKey, bars: [], loads: 0, loading: false, exhausted: false, note: null };
      if (cur.loading || cur.exhausted) return;
      if (cur.loads >= MAX_HISTORY_LOADS) {
        if (!cur.note) setOlder({ ...cur, note: `Maks. ${MAX_HISTORY_LOADS} batch histori lama` });
        return;
      }
      const end = olderEndTime(baseBars);
      if (end === null) return;
      const base = viewKey;
      setOlder({ ...cur, loading: true });
      olderAbort.current?.abort();
      const controller = (olderAbort.current = new AbortController());
      fetch(`${ohlcUrl(market, symbol, interval, range)}&endTime=${end}`, { signal: controller.signal, cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<OhlcResponse>) : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((res) => {
          setOlder((o) => {
            const prev = o && o.base === base ? o : cur;
            const merged = mergeOlderBars(prev.bars, res.bars ?? []);
            const added = merged.length - prev.bars.length;
            const exhausted = res.status === "live" && (res.hasMoreHistory === false || added === 0);
            return {
              base,
              bars: merged,
              loads: prev.loads + 1,
              loading: false,
              exhausted,
              note: exhausted ? "Awal histori Binance tercapai" : res.status !== "live" ? "Histori lama gagal dimuat" : null,
            };
          });
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setOlder((o) => ({ ...(o && o.base === base ? o : cur), loading: false, note: "Histori lama gagal dimuat" }));
        });
      return;
    }
    const next = nextHistoryRange(interval, fetchRange);
    if (!next) {
      if (!auto?.note) setAutoRange({ base: viewKey, range: fetchRange, note: isIntraday(interval) ? `Batas histori ${interval} Yahoo` : "Seluruh histori sudah dimuat" });
      return;
    }
    setAutoRange({ base: viewKey, range: next, note: null });
  };
  const loadOlderRef = useRef(loadOlder);
  loadOlderRef.current = loadOlder;
  const onReachLeftEdge = useCallback(() => loadOlderRef.current(), []);
  const historyLoading = Boolean(hist?.loading) || (auto !== null && auto.range !== range && main.loading);
  const historyNote = hist?.note ?? auto?.note ?? null;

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

  // Auto Setup adaptif: Entry/SL/TP1/TP2 dari ATR14 bar yang sedang tampil (ikut timeframe & replay, tanpa look-ahead).
  // Pasar live: dihitung dari candle terakhir yang sudah tutup, jadi level diam selama candle live masih bergerak.
  const adaptiveRaw = useMemo(
    () =>
      toggles.autoSetup
        ? computeAdaptiveSetup({
            bars: displayBars,
            interval,
            market,
            decimals,
            modeOverride: chart.setupMode,
            biasOverride: chart.setupBiasOverride,
            useClosedCandle: !replayActive,
            nowSec: replayActive ? undefined : Math.floor(Date.now() / 1000),
          })
        : null,
    [toggles.autoSetup, displayBars, interval, market, decimals, chart.setupMode, chart.setupBiasOverride, replayActive],
  );
  // Identitas objek dipertahankan selama levelnya sama, agar tick live tidak memicu gambar ulang garis/sidebar.
  const stableSetupRef = useRef<AdaptiveSetup | null>(null);
  const adaptive = sameSetup(stableSetupRef.current, adaptiveRaw) ? stableSetupRef.current : adaptiveRaw;
  useEffect(() => {
    stableSetupRef.current = adaptive;
  }, [adaptive]);

  // Rencana terkunci per simbol & timeframe. Saat Bar Replay dipakai kunci lokal replay.
  const lockKey = setupLockKey(key, interval);
  const replayLock = replayActive && replayLockState && replayLockState.base === viewKey ? replayLockState.setup : null;
  const lockedSetup = toggles.autoSetup ? (replayActive ? replayLock : (chart.lockedSetups[lockKey] ?? null)) : null;
  const activeSetup = toggles.autoSetup ? (lockedSetup ?? adaptive) : null;
  const lastBar = displayBars[displayBars.length - 1];
  // Status rencana: candle yang dimulai setelah waktu kunci dipindai high/low-nya; candle saat kunci dibuat hanya lewat
  // harga terakhir (pergerakan sebelum tombol Kunci ditekan tidak dihitung). Di Bar Replay semua bar setelah candle
  // acuan dihitung, karena bar replay adalah data historis.
  const setupProgress = useMemo(
    () =>
      lockedSetup && lastBar
        ? evaluateSetupProgress(
            lockedSetup,
            lastBar.close,
            replayActive
              ? replayProgressBars(displayBars, lockedSetup)
              : displayBars.filter((b) => b.time > lockedSetup.anchorTime && b.time * 1000 >= lockedSetup.lockedAt),
          )
        : null,
    [lockedSetup, lastBar, displayBars, replayActive],
  );
  // Suara transisi status rencana terkunci (edge-triggered): hanya saat status berpindah, tidak saat halaman dimuat,
  // rencana baru dikunci, atau tiap tick live.
  const progressTracker = useRef(createProgressTracker());
  const planId = lockedSetup ? `${lockKey}|${replayActive ? "replay|" : ""}${lockedSetup.lockedAt}` : null;
  const progressStatus = setupProgress?.status ?? null;
  useEffect(() => {
    const sound = progressTracker.current.next(planId, progressStatus);
    if (sound) triggerSound(sound);
  }, [planId, progressStatus]);
  const lockPlan = (setup: AdaptiveSetup) => {
    if (replayActive) {
      const { key: _k, interval: _i, htf: _h, lockedAt: _l, ...levels } = setup as AdaptiveSetup & { key?: unknown; interval?: unknown; htf?: unknown; lockedAt?: number };
      setReplayLockState({ base: viewKey, setup: { ...levels, lockedAt: Date.now() } });
    } else chart.lockSetup(lockKey, setup);
    triggerSound("lock");
  };
  const unlockPlan = () => {
    if (replayActive) setReplayLockState(null);
    else chart.unlockSetup(lockKey);
    triggerSound("unlock");
  };

  // Pratinjau saat level digeser di chart (label sumbu harga ikut bergerak); disimpan sebagai rencana terkunci saat dilepas.
  const [dragPreview, setDragPreview] = useState<{ lockKey: string; setup: AdaptiveSetup } | null>(null);
  const previewSetup = dragPreview && dragPreview.lockKey === lockKey && activeSetup ? dragPreview.setup : null;
  // Saham BEI LONG-only: rencana SHORT dari bias otomatis tidak digambar (kecuali pengguna memilih SHORT manual).
  const longOnlyWait = toggles.autoSetup && isLongOnlyWait(market, activeSetup, chart.setupBiasOverride);
  const autoSetup = longOnlyWait ? null : (previewSetup ?? activeSetup);

  // Full Cycle Map (DCL · HCL · WCL · 4YCL): di 1D/1W saat tombol Cycles aktif atau indikator DSS tampil.
  // Memakai bar yang sedang tampil (Bar Replay → hanya bar yang sudah terbuka, tanpa look-ahead).
  const dssShown = chart.activeIndicators.includes("dss") && !chart.hiddenIndicators.includes("dss");
  const cycleTf = interval === "1D" || interval === "1W";
  const cycleMapActive = chart.cycleMapEnabled && cycleTf;
  const fullCycleMap = useMemo(
    () => ((cycleMapActive || dssShown) && cycleTf ? analyzeFullCycleMap(displayBars, interval, assetClassForMarket(market)) : null),
    [cycleMapActive, dssShown, cycleTf, displayBars, interval, market],
  );
  // Lunar Cycle Lab (v1.4, opt-in): fase bulan s.d. bar terakhir yang tampil (Bar Replay → tanpa look-ahead) + proyeksi 35 hari.
  const moonActive = cycleMapActive && chart.cycleLayers.moon && displayBars.length > 0;
  const firstBarTime = displayBars[0]?.time ?? 0;
  const lastBarTime = displayBars[displayBars.length - 1]?.time ?? 0;
  const lunarEvents = useMemo(() => (moonActive ? computeLunarEvents(firstBarTime, lastBarTime, 35) : undefined), [moonActive, firstBarTime, lastBarTime]);
  const lunarStatus = useMemo(() => (moonActive ? getLunarStatus(lastBarTime) : null), [moonActive, lastBarTime]);
  const cycleHudBase = fullCycleMap
    ? [
        fullCycleMap.dcl && (!cycleMapActive || chart.cycleLayers.dcl)
          ? { key: "dcl", text: formatDclPill(fullCycleMap.dcl), title: dclPillTitle(fullCycleMap.dcl), alert: fullCycleMap.dcl.phase === "LOW_WINDOW" || fullCycleMap.dcl.phase === "EXTENDED" }
          : null,
        fullCycleMap.wcl && (!cycleMapActive || chart.cycleLayers.wcl)
          ? { key: "wcl", text: formatWclPill(fullCycleMap.wcl), title: wclPillTitle(fullCycleMap.wcl), alert: fullCycleMap.wcl.phase === "LOW_WINDOW" || fullCycleMap.wcl.phase === "EXTENDED" }
          : null,
        fullCycleMap.fourYear && (!cycleMapActive || chart.cycleLayers.fourYear)
          ? { key: "4y", text: formatFourYearPill(fullCycleMap.fourYear), title: fourYearPillTitle(fullCycleMap.fourYear), alert: fullCycleMap.fourYear.status.phase === "BOTTOM_ZONE_4YCL" }
          : null,
      ].filter((x): x is { key: string; text: string; title: string; alert: boolean } => x !== null)
    : [];
  // SMC Structure Lab (v1.5): semua timeframe; memakai displayBars sehingga Bar Replay tidak melihat bar sesudahnya.
  const smcAnalysis = useMemo(() => (chart.smcEnabled ? analyzeSmcStructure(displayBars) : null), [chart.smcEnabled, displayBars]);
  const cycleHudMoon = lunarStatus
    ? [...cycleHudBase, { key: "moon", text: formatLunarPill(lunarStatus), title: lunarPillTitle(lunarStatus), alert: lunarStatus.inWindow }]
    : cycleHudBase;
  const cycleHud =
    chart.smcEnabled && smcAnalysis
      ? [
          ...cycleHudMoon,
          {
            key: "smc",
            text: formatSmcPill(smcAnalysis),
            title: smcPillTitle(smcAnalysis),
            alert: smcAnalysis.dealingRange?.zone === "DISCOUNT" && smcAnalysis.trend === "BULLISH",
          },
        ]
      : cycleHudMoon;

  // Multi-Timeframe: bias timeframe besar (HTF) hanya diambil saat Auto Setup aktif; memakai cache client useOhlc.
  const htf = higherTimeframeFor(interval);
  const htfOhlc = useOhlc(market, symbol, htf ?? "1D", htf ? INTERVAL_DEFAULT_RANGE[htf] : "1Y", toggles.autoSetup && htf !== null);
  const htfBias = useMemo(() => {
    if (!htf || !toggles.autoSetup) return null;
    const d = htfOhlc.data && htfOhlc.data.key === key && htfOhlc.data.status === "live" ? htfOhlc.data : null;
    if (!d) return null;
    let hb = d.bars;
    // Replay: hanya candle HTF yang sudah tutup sebelum bar terakhir yang tampil (tanpa look-ahead).
    const last = displayBars[displayBars.length - 1];
    if (replayActive && last) {
      const limit = last.time + INTERVAL_SECONDS[interval];
      hb = hb.filter((b) => b.time + INTERVAL_SECONDS[htf] <= limit);
    }
    return localBias(hb);
  }, [htf, toggles.autoSetup, htfOhlc.data, key, replayActive, displayBars, interval]);
  const alignment = activeSetup ? evaluateMtfAlignment(activeSetup.bias, htfBias) : null;

  // Gate keputusan (LAYAK/TUNGGU/HINDARI): level dari Auto Setup aktif, aliran uang & ARA/ARB dari Quant harian live.
  const [bandarOpen, setBandarOpen] = useState(false);
  const regime = useMarketRegime(toggles.autoSetup && market === "IDX");
  const liveQuant = q?.status === "live" ? q : null;
  const decision = useMemo(
    () =>
      activeSetup
        ? evaluateDecision({
            market,
            setup: activeSetup,
            mtfAlignment: alignment,
            moneyFlow: liveQuant?.moneyFlow ?? null,
            araArb: liveQuant?.araArb ?? null,
            marketRegime: market === "IDX" ? (regime.result?.regime ?? null) : null,
          })
        : null,
    [activeSetup, market, alignment, liveQuant, regime.result],
  );

  const setLiveSetup = chart.setLiveSetup;
  useEffect(() => {
    setLiveSetup(activeSetup ? { ...activeSetup, key, interval, htf: htf ? { interval: htf, bias: htfBias, alignment } : null } : null);
  }, [activeSetup, key, interval, htf, htfBias, alignment, setLiveSetup]);
  useEffect(() => () => setLiveSetup(null), [setLiveSetup]);

  // Cone: dihitung dari bar aktif (mengikuti interval chart); cadangan cone harian dari endpoint quant.
  const cone = useMemo(() => {
    if (!toggles.cone) return null;
    const own = computeCone(displayBars, { stepSeconds: INTERVAL_SECONDS[interval] });
    if (own) return { points: own.points, up1s: own.summary.up1s, down1s: own.summary.down1s, source: "chart" as const };
    if (interval === "1D" && !replayActive && q && q.cone.length > 0) {
      return { points: q.cone as ConePoint[], up1s: q.cone20Pct.up1s, down1s: q.cone20Pct.down1s, source: "quant" as const };
    }
    return null;
  }, [toggles.cone, displayBars, interval, q, replayActive]);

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
            note: longOnlyWait ? LONG_ONLY_WAIT_TEXT : activeSetup ? `${lockedSetup ? "🔒 " : ""}${setupSummary(activeSetup)}` : main.loading ? "memuat…" : "butuh ≥ 22 bar",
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
    if (replayActive) return replayMarkers;
    if (!backtestOpen || !markersOn || !backtest) return null;
    return backtest.trades.flatMap((t) => [
      { time: t.entryTime, side: "BUY" as const, text: "BUY" },
      { time: t.exitTime, side: "SELL" as const, text: `SELL ${t.exitReason}` },
    ]);
  }, [replayActive, replayMarkers, backtestOpen, markersOn, backtest]);

  const toggleReplay = () => {
    setReplayLockState(null);
    if (replayActive) {
      setReplay(null);
      setReplayMarkers(null);
    } else {
      if (bars.length < 3) return;
      setBacktestOpen(false);
      setReplay({ base: viewKey, index: defaultReplayStart(bars.length) });
    }
    setResetToken((n) => n + 1);
  };
  const setReplayIndex = useCallback((i: number) => setReplay((r) => (r ? { ...r, index: i } : r)), []);
  // Reset / Log / Auto / bar baru mengubah sumbu harga → overlay diukur ulang secara paksa.
  const overlaySyncKey = `${resetToken}|${chart.logScale ? 1 : 0}|${chart.autoScale ? 1 : 0}|${bars.length}`;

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
          setRangeState(next);
          onIntervalChange(next.interval);
        }}
        onChartStyleChange={setChartStyle}
        onToggle={(k) => chart.toggleFeature(k)}
        backtestOpen={backtestOpen}
        onToggleBacktest={() => {
          if (!backtestOpen && replayActive) {
            setReplay(null);
            setReplayMarkers(null);
            setReplayLockState(null);
            setResetToken((n) => n + 1);
          }
          setBacktestOpen((o) => !o);
        }}
        replayActive={replayActive}
        onToggleReplay={toggleReplay}
        onOpenBandar={market === "IDX" ? () => setBandarOpen(true) : undefined}
        cycles={{
          enabled: chart.cycleMapEnabled,
          available: cycleTf,
          layers: chart.cycleLayers,
          onToggle: chart.toggleCycleMap,
          onToggleLayer: chart.toggleCycleLayer,
        }}
        smc={{
          enabled: chart.smcEnabled,
          layers: chart.smcLayers,
          onToggle: chart.toggleSmc,
          onToggleLayer: chart.toggleSmcLayer,
        }}
      />
      <div className="flex min-h-0 flex-1">
        <DrawingToolbar assetKey={key} />
        <ChartCanvas
          dataKey={`${key}|${interval}|${fetchRange}`}
          viewKey={viewKey}
          onReachLeftEdge={onReachLeftEdge}
          bars={displayBars}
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
          setupBoxes={autoSetup !== null}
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
                status={mainData ? mainData.status : null}
                loading={main.loading && !historyLoading}
                bar={bar}
                prevClose={prevClose}
                chips={chips}
                streaming={stream.connected && !replayActive}
                historyLoading={historyLoading}
                historyNote={replayActive ? null : historyNote}
                replay={replayActive}
                setupMode={
                  toggles.autoSetup
                    ? {
                        value: chart.setupMode,
                        options: (Object.keys(SETUP_MODE_LABEL) as SetupModeOverride[]).map((m) => ({ value: m, label: SETUP_MODE_LABEL[m] })),
                        onChange: (v) => {
                          // Mengganti gaya secara sengaja membuka kunci rencana agar level baru bisa dihitung.
                          if (lockedSetup && v !== chart.setupMode) unlockPlan();
                          chart.setSetupMode(v as SetupModeOverride);
                        },
                      }
                    : undefined
                }
                setupBias={
                  toggles.autoSetup
                    ? {
                        value: chart.setupBiasOverride,
                        options: (Object.keys(SETUP_BIAS_LABEL) as SetupBiasOverride[]).map((b) => ({ value: b, label: SETUP_BIAS_LABEL[b] })),
                        onChange: (v) => {
                          if (lockedSetup && v !== chart.setupBiasOverride) unlockPlan();
                          chart.setSetupBiasOverride(v as SetupBiasOverride);
                        },
                      }
                    : undefined
                }
                decision={
                  decision
                    ? {
                        status: decision.status,
                        title: decision.summary,
                        moneyFlow: liveQuant?.moneyFlow ? { status: liveQuant.moneyFlow.status, score: liveQuant.moneyFlow.score } : null,
                      }
                    : undefined
                }
                setupLock={
                  toggles.autoSetup
                    ? {
                        locked: lockedSetup !== null,
                        disabled: !lockedSetup && (!adaptive || longOnlyWait),
                        title: longOnlyWait && !lockedSetup
                          ? "Saham BEI LONG-only: tunggu reversal, atau pilih SHORT manual untuk analisis"
                          : replayActive
                          ? lockedSetup
                            ? `Level replay dikunci dari candle acuan ${anchorLabel(lockedSetup.anchorTime, interval)}; Next +1 tidak menggeser level. Klik untuk membuka kunci.`
                            : "Kunci Entry/SL/TP1/TP2 dari candle replay saat ini agar tidak ikut bergeser saat Next +1."
                          : lockedSetup
                            ? `Level dikunci dari candle acuan ${anchorLabel(lockedSetup.anchorTime, interval)}, jadi tidak ikut bergeser mengikuti harga live. Klik untuk membuka kunci. Mengganti gaya atau arah juga membuka kunci.`
                            : adaptive
                              ? `Kunci Entry/SL/TP1/TP2 dari candle acuan ${anchorLabel(adaptive.anchorTime, interval)} agar tidak ikut bergeser mengikuti harga live.`
                              : "Auto Setup belum punya level untuk dikunci",
                        onToggle: () => {
                          if (lockedSetup) unlockPlan();
                          else if (adaptive) lockPlan(adaptive);
                        },
                        progress: setupProgress,
                      }
                    : undefined
                }
                longOnlyHint={toggles.autoSetup && market === "IDX"}
                longOnlyWait={longOnlyWait ? LONG_ONLY_WAIT_TEXT : undefined}
                cycleHud={cycleHud.length > 0 ? cycleHud : undefined}
                mtf={
                  toggles.autoSetup && htf && activeSetup
                    ? alignment && htfBias
                      ? { tone: alignment === "ALIGNED" ? "up" : "warn", text: `${alignment === "ALIGNED" ? "ALIGNED" : "COUNTER-TREND"} · HTF ${htf} ${htfBias}`, title: alignment === "ALIGNED" ? `Searah tren ${htf}` : "Sinyal timeframe ini berlawanan dengan tren besar; klik LONG/SHORT untuk override searah tren" }
                      : { tone: "neutral", text: htfOhlc.loading ? `HTF ${htf} …` : `HTF ${htf} —`, title: htfOhlc.loading ? `Memuat tren ${htf}` : `Data ${htf} belum cukup untuk menentukan tren` }
                    : undefined
                }
              />
              {cycleMapActive && fullCycleMap && (
                <CycleOverlay engine={engine} bars={chartBars} map={fullCycleMap} layers={chart.cycleLayers} syncKey={overlaySyncKey} lunarEvents={lunarEvents} />
              )}
              {chart.smcEnabled && smcAnalysis && <SmcOverlay engine={engine} bars={chartBars} analysis={smcAnalysis} layers={chart.smcLayers} syncKey={overlaySyncKey} />}
              {/* Di bawah DrawingOverlay: alat gambar tetap prioritas saat mode gambar aktif. */}
              <SetupOverlay
                engine={engine}
                bars={chartBars}
                setup={longOnlyWait ? null : activeSetup}
                market={market}
                decimals={decimals}
                locked={lockedSetup !== null}
                editable={!replayActive}
                onPreview={(s) => setDragPreview(s ? { lockKey, setup: s } : null)}
                onCommit={lockPlan}
                syncKey={overlaySyncKey}
              />
              <DrawingOverlay engine={engine} bars={chartBars} assetKey={key} decimals={decimals} syncKey={overlaySyncKey} />
            </>
          )}
        </ChartCanvas>
      </div>
      {replayActive && (
        <ReplayPanel
          key={viewKey}
          bars={bars}
          index={replayIndex}
          onIndexChange={setReplayIndex}
          market={market}
          symbol={symbol}
          interval={interval}
          decimals={decimals}
          currency={asset?.currency ?? ""}
          onMarkers={setReplayMarkers}
          onExit={toggleReplay}
          onRestart={() => setReplayLockState(null)}
          autoSetup={autoSetup}
        />
      )}
      {backtestOpen && !replayActive && (
        <BacktestPanel
          bars={bars}
          market={market}
          decimals={decimals}
          currency={asset?.currency ?? ""}
          dataKey={viewKey}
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
          setRangeState(next);
          if (next.interval !== interval) onIntervalChange(next.interval);
        }}
        onScaleChange={(s) => {
          chart.setLogScale(s.log);
          chart.setAutoScale(s.auto);
        }}
        onReset={() => {
          chart.resetScale();
          setReplayLockState(null);
          setResetToken((n) => n + 1);
        }}
      />
      <BandarCalculatorModal open={bandarOpen} onClose={() => setBandarOpen(false)} symbol={symbol} currentPrice={bars.length ? bars[bars.length - 1].close : null} />
      <CompareModal open={compareOpen} onClose={() => setCompareOpen(false)} mainKey={key} />
      <IndicatorsModal open={indicatorsOpen} onClose={() => setIndicatorsOpen(false)} />
    </div>
  );
}

/** Label candle acuan untuk tooltip kunci (tanggal saja untuk 1D/1W). */
function anchorLabel(timeSec: number, interval: ChartInterval): string {
  const d = new Date(timeSec * 1000);
  return isIntraday(interval)
    ? d.toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}
