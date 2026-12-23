"use client";

import { useEffect, useState } from "react";
import type { Logical } from "lightweight-charts";
import type { OhlcBar } from "@/data/types";
import { timeToLogical, type FullCycleMap } from "@/lib/quant/cycleTracker";
import type { LunarEvent } from "@/lib/quant/lunarCycle";
import type { ChartEngine } from "./ChartCanvas";
import { useSyncRemeasure } from "./remeasure";

export interface CycleLayers {
  dcl: boolean;
  wcl: boolean;
  fourYear: boolean;
  /** Layer fase bulan (v1.4, opt-in). */
  moon: boolean;
}

interface CycleOverlayProps {
  engine: ChartEngine | null;
  /** Bar yang sedang digambar chart (indeks logis chart). */
  bars: OhlcBar[];
  map: FullCycleMap | null;
  layers: CycleLayers;
  syncKey?: string;
  /** New Moon & Full Moon (Jean Meeus) untuk layer Moon. */
  lunarEvents?: LunarEvent[];
}

export const BULL_FILL = "rgba(34, 197, 94, 0.08)";
export const BEAR_FILL = "rgba(239, 68, 68, 0.09)";
export const WCL_FILL = "rgba(245, 158, 11, 0.16)";
export const WCL_PROJ_FILL = "rgba(245, 158, 11, 0.09)";
const AMBER = "rgb(245, 158, 11)";
const BLUE = "rgb(59, 130, 246)";
const RED = "rgb(239, 68, 68)";
const GREEN_TEXT = "rgb(34, 197, 94)";
export const NEW_MOON_COLOR = "rgb(129, 140, 248)";
export const FULL_MOON_COLOR = "rgb(250, 204, 21)";
/** Jarak horizontal minimum antar-ikon bulan. */
const MOON_GAP = 20;
/** Jarak horizontal minimum antar-label agar tidak bertumpuk. */
const LABEL_GAP = 28;

/**
 * Peta siklus di main pane (bukan sub-pane RSI/MACD/DSS): fase 4 tahun (paling belakang), pita WCL (tengah),
 * badge DCL/HCL dan kotak proyeksi DCL (depan). `pointer-events-none` agar pan/zoom chart tetap jalan.
 */
export function CycleOverlay({ engine, bars, map, layers, syncKey, lunarEvents }: CycleOverlayProps) {
  const [size, setSize] = useState(() => (engine ? engine.chart.paneSize(0) : { width: 0, height: 0 }));
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!engine || !map) return;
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
  }, [engine, map]);

  useSyncRemeasure(syncKey, !!engine && !!map, () => {
    if (!engine) return;
    const pane = engine.chart.paneSize(0);
    setSize((s) => (s.width === pane.width && s.height === pane.height ? s : { width: pane.width, height: pane.height }));
    setTick((t) => t + 1);
  });

  if (!engine || !map || bars.length === 0 || size.width <= 0 || size.height <= 0) return null;
  const ts = engine.chart.timeScale();
  const W = size.width;
  const H = size.height;
  // LWC v5 `logicalToCoordinate` hanya menerima indeks bulat (pecahan → 0). Waktu fase bulan/proyeksi jatuh di
  // antara bar, jadi koordinat diambil dari dua indeks bulat terdekat lalu diinterpolasi linier.
  const xOf = (t: number) => {
    const logical = timeToLogical(bars, t, map.barsPerDay);
    const lo = Math.floor(logical);
    const frac = logical - lo;
    const x0 = ts.logicalToCoordinate(lo as Logical);
    if (x0 === null) return null;
    if (frac === 0) return x0;
    const x1 = ts.logicalToCoordinate((lo + 1) as Logical);
    return x1 === null ? x0 : x0 + (x1 - x0) * frac;
  };
  const span = (a: number, b: number) => {
    const x1 = xOf(a);
    const x2 = xOf(b);
    if (x1 === null || x2 === null) return null;
    const l = Math.max(-1, Math.min(x1, x2));
    const r = Math.min(W + 1, Math.max(x1, x2));
    return r > l ? { x: l, w: r - l } : null;
  };
  const yOf = (p: number) => engine.price.priceToCoordinate(p);
  const clipId = `cycle-clip-${Math.round(W)}x${Math.round(H)}`;

  const fourYear = layers.fourYear ? map.fourYear : null;
  const wcl = layers.wcl ? map.wcl : null;
  const dcl = layers.dcl ? map.dcl : null;

  // Badge DCL dengan anti-overlap sederhana: label teks dilewati bila terlalu dekat dengan label sebelumnya.
  let lastLabelX = -Infinity;
  const dclBadges = (dcl?.marks ?? []).flatMap((m) => {
    const x = xOf(m.time);
    const y = yOf(m.price);
    if (x === null || y === null || x < -20 || x > W + 20) return [];
    const showText = x - lastLabelX >= LABEL_GAP;
    if (showText) lastLabelX = x;
    const showDuration = showText && m.barsFromPrev !== null && (m.barsFromPrev ?? 0) > 0;
    return [{ m, x, y, showText, showDuration }];
  });

  // Ikon bulan dengan anti-overlap horizontal ≥ 20 px (garis tetap digambar untuk setiap event).
  let lastMoonX = -Infinity;
  const moonMarks =
    layers.moon && lunarEvents && lunarEvents.length > 0
      ? lunarEvents.flatMap((ev) => {
          const x = xOf(ev.time);
          if (x === null || x < -10 || x > W + 10) return [];
          const showIcon = x - lastMoonX >= MOON_GAP;
          if (showIcon) lastMoonX = x;
          return [{ ev, x, showIcon }];
        })
      : null;

  return (
    <div data-testid="cycle-layer" className="pointer-events-none absolute top-0 left-0 z-[3]" style={{ width: W, height: H }}>
      <svg width={W} height={H} data-testid="cycle-overlay" className="pointer-events-none absolute top-0 left-0">
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={0} width={W} height={H} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`} fontSize={9} fontWeight={600} className="select-none">
          {fourYear && (
            <g data-testid="cycle-layer-4y">
              {fourYear.segments.map((s, i) => {
                const r = span(s.startTime, s.endTime);
                if (!r) return null;
                const bull = s.kind === "BULL_3Y";
                return (
                  <g key={`seg-${i}`} data-testid="cycle-4y-seg" data-kind={s.kind}>
                    <rect x={r.x} y={0} width={r.w} height={H} fill={bull ? BULL_FILL : BEAR_FILL} />
                    {r.w >= 48 && (
                      <text x={Math.max(r.x, 0) + 4} y={H - 6} fill={bull ? GREEN_TEXT : RED} fillOpacity={0.8}>
                        {bull ? "Bull ~3T" : "Bear ~1T"}
                      </text>
                    )}
                  </g>
                );
              })}
              {fourYear.lows.map((l, i) => {
                const x = xOf(l.time);
                if (x === null || x < 0 || x > W) return null;
                return (
                  <g key={`low-${i}`} data-testid="cycle-4y-low" data-projected={l.projected ? "true" : "false"}>
                    <line x1={x} x2={x} y1={0} y2={H} stroke={RED} strokeOpacity={0.5} strokeDasharray="4 4" />
                    <text x={Math.min(x + 4, W - 70)} y={H - 18} fill={RED}>
                      {l.projected ? "4Y Cycle Low (est.)" : "4Y Cycle Low"}
                    </text>
                  </g>
                );
              })}
            </g>
          )}
          {wcl && (
            <g data-testid="cycle-layer-wcl">
              {wcl.marks.map((m, i) => {
                const r = span(m.startTime, m.endTime);
                if (!r) return null;
                return (
                  <g key={`wcl-${i}`} data-testid="cycle-wcl-band" data-projected="false" data-confluence={m.is4YclConfluence ? "true" : "false"}>
                    <rect x={r.x} y={0} width={Math.max(r.w, 3)} height={H} fill={WCL_FILL} />
                    <text x={r.x + r.w / 2} y={12} textAnchor="middle" fill={AMBER}>
                      WCL
                    </text>
                    {m.is4YclConfluence && (
                      <g data-testid="cycle-4ycl-badge">
                        <rect x={r.x + r.w / 2 - 15} y={17} width={30} height={12} rx={2} fill={RED} />
                        <text x={r.x + r.w / 2} y={26} textAnchor="middle" fill="#fff">
                          4YCL
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
              {(() => {
                const p = wcl.projection;
                const r = span(p.startTime, p.endTime);
                if (!r) return null;
                return (
                  <g data-testid="cycle-wcl-band" data-projected="true" data-confluence={p.is4YclConfluence ? "true" : "false"}>
                    <rect x={r.x} y={0} width={r.w} height={H} fill={WCL_PROJ_FILL} stroke={AMBER} strokeOpacity={0.6} strokeDasharray="4 3" />
                    <text x={r.x + r.w / 2} y={12} textAnchor="middle" fill={AMBER}>
                      WCL berikutnya
                    </text>
                    {p.is4YclConfluence && (
                      <g data-testid="cycle-4ycl-badge">
                        <rect x={r.x + r.w / 2 - 15} y={17} width={30} height={12} rx={2} fill={RED} />
                        <text x={r.x + r.w / 2} y={26} textAnchor="middle" fill="#fff">
                          4YCL
                        </text>
                      </g>
                    )}
                  </g>
                );
              })()}
            </g>
          )}
          {moonMarks && (
            <g data-testid="cycle-layer-moon">
              {moonMarks.map(({ ev, x, showIcon }, i) => {
                const color = ev.kind === "NEW_MOON" ? NEW_MOON_COLOR : FULL_MOON_COLOR;
                return (
                  <g
                    key={`moon-${i}`}
                    data-testid="cycle-moon-marker"
                    data-kind={ev.kind}
                    data-projected={ev.projected ? "true" : "false"}
                    opacity={ev.projected ? 0.65 : 1}
                  >
                    <line x1={x} x2={x} y1={0} y2={H} stroke={color} strokeOpacity={0.28} strokeDasharray="2 4" />
                    {showIcon &&
                      (ev.kind === "NEW_MOON" ? (
                        <circle data-testid="cycle-moon-icon" cx={x} cy={38} r={4.5} fill="rgb(30, 27, 75)" stroke={color} strokeWidth={1.5} />
                      ) : (
                        <circle data-testid="cycle-moon-icon" cx={x} cy={38} r={4.5} fill={color} />
                      ))}
                  </g>
                );
              })}
            </g>
          )}
          {dcl && (
            <g data-testid="cycle-layer-dcl">
              {(() => {
                const r = span(dcl.projection.startTime, dcl.projection.endTime);
                if (!r) return null;
                return (
                  <g data-testid="cycle-dcl-projection">
                    <rect x={r.x} y={H * 0.55} width={r.w} height={H * 0.4} fill="rgba(59, 130, 246, 0.05)" stroke={BLUE} strokeOpacity={0.7} strokeDasharray="5 4" />
                    <text x={r.x + 4} y={H * 0.55 + 12} fill={BLUE}>
                      DCL {dcl.windowMin}–{dcl.windowMax}
                    </text>
                  </g>
                );
              })()}
              {dcl.hcls.map((h, i) => {
                const x = xOf(h.time);
                const y = yOf(h.price);
                if (x === null || y === null || x < -20 || x > W + 20) return null;
                return (
                  <g key={`hcl-${i}`} data-testid="cycle-hcl">
                    <circle cx={x} cy={y + 6} r={2.5} fill={BLUE} fillOpacity={0.7} />
                    <text x={x} y={y + 18} textAnchor="middle" fill={BLUE} fillOpacity={0.8} fontWeight={500}>
                      HCL
                    </text>
                  </g>
                );
              })}
              {dclBadges.map(({ m, x, y, showText, showDuration }, i) => (
                <g key={`dcl-${i}`} data-testid="cycle-dcl-badge" data-label={showText ? "true" : "false"}>
                  <polygon points={`${x},${y + 4} ${x - 4},${y + 10} ${x + 4},${y + 10}`} fill={BLUE} />
                  {showText && (
                    <>
                      <rect x={x - 13} y={y + 11} width={26} height={12} rx={2} fill={BLUE} />
                      <text x={x} y={y + 20} textAnchor="middle" fill="#fff">
                        DCL
                      </text>
                    </>
                  )}
                  {showDuration && (
                    <text x={x} y={y + 33} textAnchor="middle" fill={BLUE} fontWeight={500} data-testid="cycle-dcl-duration">
                      {m.barsFromPrev}d
                    </text>
                  )}
                </g>
              ))}
            </g>
          )}
        </g>
      </svg>
    </div>
  );
}
