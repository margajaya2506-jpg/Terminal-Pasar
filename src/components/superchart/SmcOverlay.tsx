"use client";

import { useEffect, useState } from "react";
import type { Logical } from "lightweight-charts";
import type { OhlcBar } from "@/data/types";
import { DEALING_RANGE_BARS, type SmcAnalysis } from "@/lib/quant/smcStructure";
import type { ChartEngine } from "./ChartCanvas";
import { useSyncRemeasure } from "./remeasure";

export interface SmcLayers {
  structure: boolean;
  fvg: boolean;
  ob: boolean;
  pd: boolean;
}

interface SmcOverlayProps {
  engine: ChartEngine | null;
  /** Bar yang sedang digambar chart (indeks bar = indeks logis chart). */
  bars: OhlcBar[];
  analysis: SmcAnalysis | null;
  layers: SmcLayers;
  syncKey?: string;
}

export const FVG_BULL_FILL = "rgba(34, 197, 94, 0.14)";
export const FVG_BEAR_FILL = "rgba(239, 68, 68, 0.14)";
export const OB_BULL_FILL = "rgba(14, 165, 233, 0.16)";
export const OB_BEAR_FILL = "rgba(249, 115, 22, 0.16)";
const GREEN = "rgb(34, 197, 94)";
const RED = "rgb(239, 68, 68)";
const SKY = "rgb(14, 165, 233)";
const ORANGE = "rgb(249, 115, 22)";
const SLATE = "rgb(148, 163, 184)";
const OTE_FILL = "rgba(168, 85, 247, 0.08)";
const PURPLE = "rgb(168, 85, 247)";

/**
 * SMC Structure Lab di main pane (bukan sub-pane RSI/MACD/DSS): Premium/Discount + OTE (paling belakang), FVG, Order Block,
 * lalu garis BOS/CHoCH (depan). `pointer-events-none` agar pan/zoom chart tetap jalan.
 */
export function SmcOverlay({ engine, bars, analysis, layers, syncKey }: SmcOverlayProps) {
  const [size, setSize] = useState(() => (engine ? engine.chart.paneSize(0) : { width: 0, height: 0 }));
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!engine || !analysis) return;
    let raf = 0;
    const measure = () => {
      const pane = engine.chart.paneSize(0);
      setSize((s) => (s.width === pane.width && s.height === pane.height ? s : { width: pane.width, height: pane.height }));
      setTick((t) => t + 1);
    };
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        measure();
      });
    };
    const ts = engine.chart.timeScale();
    ts.subscribeVisibleLogicalRangeChange(schedule);
    const el = engine.chart.chartElement?.();
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(schedule);
      ro.observe(el);
    }
    el?.addEventListener("wheel", schedule, { passive: true });
    measure();
    return () => {
      cancelAnimationFrame(raf);
      ts.unsubscribeVisibleLogicalRangeChange(schedule);
      el?.removeEventListener("wheel", schedule);
      ro?.disconnect();
    };
  }, [engine, analysis]);

  useSyncRemeasure(syncKey, !!engine && !!analysis, () => {
    if (!engine) return;
    const pane = engine.chart.paneSize(0);
    setSize((s) => (s.width === pane.width && s.height === pane.height ? s : { width: pane.width, height: pane.height }));
    setTick((t) => t + 1);
  });

  if (!engine || !analysis || bars.length === 0 || size.width <= 0 || size.height <= 0) return null;
  const ts = engine.chart.timeScale();
  const W = size.width;
  const H = size.height;
  // LWC v5 `logicalToCoordinate` hanya menerima indeks bulat (pecahan → 0): pakai floor/floor + 1 lalu interpolasi.
  const xAt = (logical: number) => {
    const lo = Math.floor(logical);
    const frac = logical - lo;
    const x0 = ts.logicalToCoordinate(lo as Logical);
    if (x0 === null) return null;
    if (frac === 0) return x0;
    const x1 = ts.logicalToCoordinate((lo + 1) as Logical);
    return x1 === null ? x0 : x0 + (x1 - x0) * frac;
  };
  const yOf = (p: number) => engine.price.priceToCoordinate(p);
  /** Kotak dari bar `index` ke tepi kanan pane antara dua harga. */
  const boxToRight = (index: number, bottom: number, top: number) => {
    const x = xAt(index);
    const y1 = yOf(top);
    const y2 = yOf(bottom);
    if (x === null || y1 === null || y2 === null || x >= W) return null;
    const left = Math.max(-1, x);
    const yTop = Math.min(y1, y2);
    return { x: left, y: yTop, w: W + 1 - left, h: Math.max(1, Math.abs(y2 - y1)) };
  };
  const clipId = `smc-clip-${Math.round(W)}x${Math.round(H)}`;
  const dr = layers.pd ? analysis.dealingRange : null;

  return (
    <div data-testid="smc-layer" className="pointer-events-none absolute top-0 left-0 z-[4]" style={{ width: W, height: H }}>
      <svg width={W} height={H} data-testid="smc-overlay" className="pointer-events-none absolute top-0 left-0">
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={0} width={W} height={H} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`} fontSize={9} fontWeight={600} className="select-none">
          {dr &&
            (() => {
              const start = Math.max(0, bars.length - DEALING_RANGE_BARS);
              const xs = xAt(start);
              const yEq = yOf(dr.equilibrium);
              const ote = boxToRight(start, dr.oteBottom, dr.oteTop);
              if (xs === null || yEq === null) return null;
              const left = Math.max(-1, xs);
              return (
                <g data-testid="smc-layer-pd" data-zone={dr.zone}>
                  {ote && (
                    <g data-testid="smc-pd-ote">
                      <rect x={ote.x} y={ote.y} width={ote.w} height={ote.h} fill={OTE_FILL} />
                      <text x={W - 4} y={ote.y + ote.h / 2 + 3} textAnchor="end" fill={PURPLE} fillOpacity={0.85}>
                        OTE
                      </text>
                    </g>
                  )}
                  <g data-testid="smc-pd-eq">
                    <line x1={left} x2={W} y1={yEq} y2={yEq} stroke={SLATE} strokeOpacity={0.7} strokeDasharray="6 4" />
                    <text x={W - 4} y={yEq - 3} textAnchor="end" fill={SLATE}>
                      Eq 50%
                    </text>
                  </g>
                </g>
              );
            })()}
          {layers.fvg && analysis.activeFvgs.length > 0 && (
            <g data-testid="smc-layer-fvg">
              {analysis.activeFvgs.map((z) => {
                const r = boxToRight(z.startIndex, z.bottom, z.top);
                const yCe = yOf(z.ce);
                if (!r) return null;
                const bull = z.direction === "BULLISH";
                return (
                  <g key={`fvg-${z.direction}-${z.startIndex}`} data-testid="smc-fvg-box" data-direction={z.direction}>
                    <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={bull ? FVG_BULL_FILL : FVG_BEAR_FILL} />
                    {yCe !== null && <line x1={r.x} x2={W} y1={yCe} y2={yCe} stroke={bull ? GREEN : RED} strokeOpacity={0.45} strokeWidth={0.75} />}
                    <text x={r.x + 3} y={r.y + Math.min(r.h, 12) - 2} fill={bull ? GREEN : RED}>
                      FVG
                    </text>
                  </g>
                );
              })}
            </g>
          )}
          {layers.ob && analysis.activeObs.length > 0 && (
            <g data-testid="smc-layer-ob">
              {analysis.activeObs.map((z) => {
                const r = boxToRight(z.startIndex, z.bottom, z.top);
                if (!r) return null;
                const bull = z.direction === "BULLISH";
                const color = bull ? SKY : ORANGE;
                return (
                  <g key={`ob-${z.direction}-${z.startIndex}`} data-testid="smc-ob-box" data-direction={z.direction}>
                    <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={bull ? OB_BULL_FILL : OB_BEAR_FILL} stroke={color} strokeOpacity={0.6} strokeWidth={1} />
                    <text x={r.x + 3} y={r.y + r.h - 3} fill={color}>
                      {bull ? "OB+" : "OB-"}
                    </text>
                  </g>
                );
              })}
            </g>
          )}
          {layers.structure && analysis.structures.length > 0 && (
            <g data-testid="smc-layer-structure">
              {analysis.structures.map((e) => {
                const x1 = xAt(e.pivotIndex);
                const x2 = xAt(e.breakIndex);
                const y = yOf(e.price);
                if (x1 === null || x2 === null || y === null || x2 < -40 || x1 > W + 40) return null;
                const bull = e.direction === "BULLISH";
                const color = bull ? GREEN : RED;
                const mid = (x1 + x2) / 2;
                return (
                  <g key={`st-${e.breakIndex}-${e.direction}`} data-testid="smc-structure-mark" data-kind={e.kind} data-direction={e.direction}>
                    <line x1={x1} x2={x2} y1={y} y2={y} stroke={color} strokeOpacity={0.85} strokeDasharray="4 3" />
                    <text x={mid} y={bull ? y - 4 : y + 11} textAnchor="middle" fill={color}>
                      {e.kind}
                    </text>
                  </g>
                );
              })}
            </g>
          )}
        </g>
      </svg>
    </div>
  );
}
