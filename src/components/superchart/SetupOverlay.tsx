"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Logical, Time } from "lightweight-charts";
import type { MarketCode, OhlcBar } from "@/data/types";
import { barIndexAt } from "@/lib/drawing/geometry";
import { formatNumber } from "@/lib/format";
import { updateSetupLevel, type AdaptiveSetup, type SetupLevelField } from "@/lib/quant/adaptiveSetup";
import { cn } from "@/lib/cn";
import type { ChartEngine } from "./ChartCanvas";
import { useSyncRemeasure } from "./remeasure";
import { LABEL_LEFT_PAD, LABEL_SAFE_RIGHT_PAD, fitSetupLabel, setupLabelMode } from "./setupLabels";

interface SetupOverlayProps {
  engine: ChartEngine | null;
  bars: OhlcBar[];
  setup: AdaptiveSetup | null;
  market: MarketCode;
  decimals: number;
  locked?: boolean;
  /** `false` = level tidak bisa digeser (mis. Bar Replay). */
  editable?: boolean;
  /** Dipanggil terus selama drag (untuk label sumbu harga) dan `null` saat selesai. */
  onPreview?: (setup: AdaptiveSetup | null) => void;
  /** Dipanggil sekali saat drag dilepas bila level berubah. */
  onCommit?: (setup: AdaptiveSetup) => void;
  /** Berubah saat Reset / Log / Auto / jumlah bar berubah → paksa ukur ulang koordinat. */
  syncKey?: string;
}

export const PROFIT_FILL = "rgba(34, 197, 94, 0.16)";
export const PROFIT_FILL_TP2 = "rgba(34, 197, 94, 0.08)";
export const RISK_FILL = "rgba(239, 68, 68, 0.16)";
const GREEN = "rgb(34, 197, 94)";
const RED = "rgb(239, 68, 68)";
const ACCENT = "rgb(59, 130, 246)";
/** Lebar minimal kotak (px) agar tetap terlihat walau candle acuan ada di tepi kanan. */
export const MIN_BOX_WIDTH = 140;
const HIT_HEIGHT = 10;
const LABEL_MIN_ZONE = 14;

const LEVELS: { field: SetupLevelField; label: string }[] = [
  { field: "target2", label: "Target 2" },
  { field: "target1", label: "Target 1" },
  { field: "entry", label: "Entry" },
  { field: "stopLoss", label: "Stop loss" },
];

const signedPct = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatNumber(Math.abs(v), Math.abs(v) < 10 ? 2 : 1)}%`;
const rr = (v: number) => formatNumber(v, v < 10 ? 2 : 1);

/**
 * Kotak posisi bergaya Long/Short Position Tool: zona profit (Entry→TP1→TP2) hijau dan zona risiko (Entry→SL) merah,
 * dari candle acuan sampai tepi kanan area plot. Wrapper & SVG `pointer-events-none` supaya pan/zoom chart tetap bebas;
 * hanya 4 hit-area garis level yang menangkap mouse untuk digeser.
 */
export function SetupOverlay({ engine, bars, setup, market, decimals, locked = false, editable = true, onPreview, onCommit, syncKey }: SetupOverlayProps) {
  const [size, setSize] = useState(() => (engine ? engine.chart.paneSize(0) : { width: 0, height: 0 }));
  const [, setTick] = useState(0);
  const [drag, setDrag] = useState<{ field: SetupLevelField; base: AdaptiveSetup; draft: AdaptiveSetup } | null>(null);
  const [hover, setHover] = useState<SetupLevelField | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const svgRef = useRef<SVGSVGElement>(null);
  const cbRef = useRef({ onPreview, onCommit });
  cbRef.current = { onPreview, onCommit };

  /* ---------------- sinkron pan/zoom/ukuran (tanpa loop saat diam) ---------------- */

  useEffect(() => {
    if (!engine || !setup) return;
    let raf = 0;
    let looping = false;
    let sig = "";
    const measure = () => {
      const pane = engine.chart.paneSize(0);
      const ref = setup.entry;
      const next = [pane.width, pane.height, engine.price.priceToCoordinate(ref), engine.price.priceToCoordinate(ref * 1.1), engine.chart.timeScale().timeToCoordinate?.(setup.anchorTime as Time)].join("|");
      if (next !== sig) {
        sig = next;
        setSize((s) => (s.width === pane.width && s.height === pane.height ? s : { width: pane.width, height: pane.height }));
        setTick((t) => t + 1);
      }
    };
    const schedule = () => {
      if (raf || looping) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        measure();
      });
    };
    // Selama tombol mouse/sentuh ditekan di chart (pan, tarik skala harga) ukur tiap frame; berhenti saat dilepas.
    const loop = () => {
      measure();
      if (looping) raf = requestAnimationFrame(loop);
    };
    const startLoop = () => {
      if (looping) return;
      looping = true;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    };
    const stopLoop = () => {
      looping = false;
      schedule();
    };
    const ts = engine.chart.timeScale();
    ts.subscribeVisibleLogicalRangeChange(schedule);
    const el = engine.chart.chartElement?.();
    let ro: ResizeObserver | null = null;
    if (el) {
      el.addEventListener("pointerdown", startLoop);
      el.addEventListener("wheel", schedule, { passive: true });
      window.addEventListener("pointerup", stopLoop);
      if (typeof ResizeObserver !== "undefined") {
        ro = new ResizeObserver(schedule);
        ro.observe(el);
      }
    }
    measure();
    return () => {
      looping = false;
      cancelAnimationFrame(raf);
      ts.unsubscribeVisibleLogicalRangeChange(schedule);
      if (el) {
        el.removeEventListener("pointerdown", startLoop);
        el.removeEventListener("wheel", schedule);
        window.removeEventListener("pointerup", stopLoop);
      }
      ro?.disconnect();
    };
  }, [engine, setup]);

  // Reset / Log / Auto mengubah skala harga tanpa event pan/zoom: ukur ulang secara paksa.
  useSyncRemeasure(syncKey, !!engine && !!setup, () => {
    if (!engine) return;
    const pane = engine.chart.paneSize(0);
    setSize((s) => (s.width === pane.width && s.height === pane.height ? s : { width: pane.width, height: pane.height }));
    setTick((t) => t + 1);
  });

  /* ---------------- drag level ---------------- */

  const setChartInteractive = useCallback(
    (on: boolean) => {
      engine?.chart.applyOptions({ handleScroll: on, handleScale: on });
    },
    [engine],
  );

  const priceAt = useCallback(
    (clientY: number) => {
      const svg = svgRef.current;
      if (!svg || !engine) return null;
      const p = engine.price.coordinateToPrice(clientY - svg.getBoundingClientRect().top);
      return p === null ? null : (p as number);
    },
    [engine],
  );

  const startDrag = (field: SetupLevelField) => (e: React.PointerEvent | React.MouseEvent) => {
    if (!setup || !editable || e.button !== 0 || dragRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    setChartInteractive(false);
    const next = { field, base: setup, draft: setup };
    dragRef.current = next;
    setDrag(next);
  };

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      e.preventDefault();
      const price = priceAt(e.clientY);
      if (price === null) return;
      const draft = updateSetupLevel(d.draft, d.field, price, market, decimals);
      if (draft === d.draft) return;
      const next = { ...d, draft };
      dragRef.current = next;
      setDrag(next);
      cbRef.current.onPreview?.(draft);
    };
    const onUp = () => {
      const d = dragRef.current;
      if (!d) return; // pointerup & mouseup bisa datang berdua: commit sekali saja
      dragRef.current = null;
      setDrag(null);
      setChartInteractive(true);
      cbRef.current.onPreview?.(null);
      if (d.draft !== d.base) cbRef.current.onCommit?.(d.draft);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("mouseup", onUp, true);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("mouseup", onUp, true);
    };
  }, [dragging, priceAt, market, decimals, setChartInteractive]);

  // Unmount / setup hilang di tengah drag → pulihkan pan & zoom chart.
  useEffect(
    () => () => {
      if (dragRef.current) {
        dragRef.current = null;
        setChartInteractive(true);
        cbRef.current.onPreview?.(null);
      }
    },
    [setChartInteractive],
  );

  /* ---------------- geometri ---------------- */

  const view = drag?.draft ?? setup;
  if (!engine || !view || size.width <= 0 || size.height <= 0) return null;
  const y = (p: number) => {
    const c = engine.price.priceToCoordinate(p);
    return c === null ? null : (c as number);
  };
  const yE = y(view.entry);
  const yS = y(view.stopLoss);
  const y1 = y(view.target1);
  const y2 = y(view.target2);
  if (yE === null || yS === null || y1 === null || y2 === null) return null;

  const ts = engine.chart.timeScale();
  let ax = ts.timeToCoordinate?.(view.anchorTime as Time) ?? null;
  if (ax === null && bars.length > 0) ax = ts.logicalToCoordinate(barIndexAt(bars, view.anchorTime) as Logical);
  const x2 = size.width;
  const x1 = Math.max(0, Math.min(ax === null ? 0 : (ax as number), x2 - MIN_BOX_WIDTH));
  const w = x2 - x1;
  const band = (a: number, b: number) => ({ top: Math.min(a, b), h: Math.abs(a - b) });
  const tp1Zone = band(yE, y1);
  const tp2Zone = band(y1, y2);
  const slZone = band(yE, yS);
  const price = (v: number) => formatNumber(v, decimals);
  const tx = x1 + LABEL_LEFT_PAD;
  const long = view.bias === "LONG";
  // Label diletakkan di dalam zona, menempel ke garis terjauh dari Entry.
  const inside = (lineY: number, zone: { top: number; h: number }) => (lineY <= zone.top + 0.5 ? lineY + 11 : lineY - 3);

  const labels = {
    tp2: `TP2 · ${price(view.target2)} (${signedPct(view.tp2Pct)} · ${rr(view.rr2)}R)`,
    tp1: `TP1 · ${price(view.target1)} (${signedPct(view.tp1Pct)} · ${rr(view.rr1)}R)`,
    entry: `ENTRY · ${price(view.entry)} · R:R 1:${rr(view.rr1)}${locked ? " 🔒" : ""}`,
    sl: `SL · ${price(view.stopLoss)} (${signedPct(view.slPct)})`,
  };
  const lineY: Record<SetupLevelField, number> = { entry: yE, stopLoss: yS, target1: y1, target2: y2 };
  // Kotak sempit (dekat tepi kanan): label ringkas atau disembunyikan, selalu dipotong sebelum padding kanan aman.
  const labelMode = setupLabelMode(w);
  const shown = {
    tp2: fitSetupLabel(labels.tp2, "TP2", w),
    tp1: fitSetupLabel(labels.tp1, "TP1", w),
    entry: fitSetupLabel(labels.entry, `ENTRY${locked ? " 🔒" : ""}`, w),
    sl: fitSetupLabel(labels.sl, "SL", w),
  };
  const clipId = `setup-label-clip-${Math.round(x1)}-${Math.round(w)}`;
  const labelClass = "overflow-hidden text-ellipsis whitespace-nowrap";

  return (
    // pointer-events-none: kotak tidak boleh menelan drag pan / wheel zoom kanvas Lightweight Charts.
    <div data-testid="setup-layer" className="pointer-events-none absolute top-0 left-0 z-[5]" style={{ width: size.width, height: size.height }}>
      <svg
        ref={svgRef}
        width={size.width}
        height={size.height}
        data-testid="setup-overlay"
        data-bias={view.bias}
        data-dragging={drag ? drag.field : undefined}
        className="pointer-events-none absolute top-0 left-0"
      >
        <g data-testid="setup-box" data-x1={Math.round(x1)} data-x2={Math.round(x2)}>
          <rect data-zone="tp2" x={x1} y={tp2Zone.top} width={w} height={tp2Zone.h} fill={PROFIT_FILL_TP2} />
          <rect data-zone="tp1" x={x1} y={tp1Zone.top} width={w} height={tp1Zone.h} fill={PROFIT_FILL} />
          <rect data-zone="sl" x={x1} y={slZone.top} width={w} height={slZone.h} fill={RISK_FILL} />
          <line x1={x1} x2={x2} y1={y2} y2={y2} stroke={GREEN} strokeWidth={1} strokeDasharray="5 4" />
          <line x1={x1} x2={x2} y1={y1} y2={y1} stroke={GREEN} strokeWidth={1.5} />
          <line x1={x1} x2={x2} y1={yS} y2={yS} stroke={RED} strokeWidth={1.5} />
          <line x1={x1} x2={x2} y1={yE} y2={yE} stroke={ACCENT} strokeWidth={2} />
        </g>
        <defs>
          <clipPath id={clipId}>
            <rect x={x1} y={0} width={Math.max(0, w - LABEL_SAFE_RIGHT_PAD)} height={size.height} />
          </clipPath>
        </defs>
        <g
          className="pointer-events-none select-none"
          fontSize={10}
          fontWeight={600}
          style={{ fontVariantNumeric: "tabular-nums" }}
          clipPath={`url(#${clipId})`}
          data-testid="setup-labels"
          data-label-mode={labelMode}
        >
          {tp2Zone.h >= LABEL_MIN_ZONE && shown.tp2 && (
            <text data-label="tp2" x={tx} y={inside(y2, tp2Zone)} fill={GREEN} className={labelClass} data-full={labels.tp2}>
              {shown.tp2}
            </text>
          )}
          {shown.tp1 && (
            <text data-label="tp1" x={tx} y={tp1Zone.h >= LABEL_MIN_ZONE ? inside(y1, tp1Zone) : y1 + (long ? -3 : 11)} fill={GREEN} className={labelClass} data-full={labels.tp1}>
              {shown.tp1}
            </text>
          )}
          {shown.entry && (
            <text data-label="entry" x={tx} y={long ? yE + 11 : yE - 3} fill={ACCENT} className={labelClass} data-full={labels.entry}>
              {shown.entry}
            </text>
          )}
          {shown.sl && (
            <text data-label="sl" x={tx} y={slZone.h >= LABEL_MIN_ZONE ? inside(yS, slZone) : yS + (long ? 11 : -3)} fill={RED} className={labelClass} data-full={labels.sl}>
              {shown.sl}
            </text>
          )}
        </g>
        {editable &&
          LEVELS.map(({ field, label }) => {
            const ly = lineY[field];
            const active = drag?.field === field || (!drag && hover === field);
            const color = field === "entry" ? ACCENT : field === "stopLoss" ? RED : GREEN;
            return (
              <g key={field}>
                <rect
                  data-testid="setup-handle"
                  data-field={field}
                  aria-label={`Geser ${label}`}
                  x={x1}
                  y={ly - HIT_HEIGHT / 2}
                  width={w}
                  height={HIT_HEIGHT}
                  fill="transparent"
                  className={cn("pointer-events-auto cursor-ns-resize")}
                  style={{ pointerEvents: "all" }}
                  onPointerDown={startDrag(field)}
                  onMouseDown={startDrag(field)}
                  onPointerEnter={() => setHover(field)}
                  onMouseEnter={() => setHover(field)}
                  onPointerLeave={() => setHover((h) => (h === field ? null : h))}
                  onMouseLeave={() => setHover((h) => (h === field ? null : h))}
                >
                  <title>{`Geser ${label} (lepas untuk mengunci rencana)`}</title>
                </rect>
                {active && <circle data-testid="setup-handle-dot" cx={x2 - 10} cy={ly} r={4} fill={color} stroke="white" strokeWidth={1} className="pointer-events-none" />}
              </g>
            );
          })}
      </svg>
    </div>
  );
}
