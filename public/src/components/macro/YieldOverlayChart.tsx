"use client";

import { useEffect, useRef } from "react";
import { ColorType, CrosshairMode, LineSeries, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { CHART_THEMES } from "@/components/charts/LightweightChart";
import type { BondYieldRow } from "@/data/macroTypes";
import { BOND_COUNTRY_MAP } from "@/lib/macro/bonds";
import { useTerminalStore } from "@/store/useTerminalStore";

/** Overlay yield multi-negara (Lightweight Charts v5, satu LineSeries per negara). */
export function YieldOverlayChart({ rows, hidden, height = 260 }: { rows: BondYieldRow[]; hidden: readonly string[]; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef(new Map<string, ISeriesApi<"Line">>());
  const theme = useTerminalStore((s) => s.theme);
  const palette = CHART_THEMES[theme];

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const chart = createChart(el, {
      width: el.clientWidth || 600,
      height,
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { scaleMargins: { top: 0.08, bottom: 0.08 } },
      timeScale: { timeVisible: false, rightOffset: 2 },
      localization: { priceFormatter: (p: number) => `${p.toFixed(2)}%` },
    });
    chartRef.current = chart;
    const series = seriesRef.current;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) chart.applyOptions({ width: Math.floor(w) });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      series.clear();
    };
  }, [height]);

  useEffect(() => {
    chartRef.current?.applyOptions({
      layout: { background: { type: ColorType.Solid, color: palette.bg }, textColor: palette.text, fontSize: 11 },
      grid: { vertLines: { color: palette.grid }, horzLines: { color: palette.grid } },
      rightPriceScale: { borderColor: palette.border },
      timeScale: { borderColor: palette.border },
    });
  }, [palette]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const map = seriesRef.current;
    const wanted = new Set(rows.map((r) => r.country));
    for (const [code, s] of map) {
      if (!wanted.has(code as BondYieldRow["country"])) {
        chart.removeSeries(s);
        map.delete(code);
      }
    }
    for (const r of rows) {
      let s = map.get(r.country);
      if (!s) {
        s = chart.addSeries(LineSeries, { lineWidth: 2, priceLineVisible: false, lastValueVisible: true, crosshairMarkerRadius: 3 });
        map.set(r.country, s);
      }
      s.applyOptions({ color: BOND_COUNTRY_MAP[r.country].color, title: r.country, visible: !hidden.includes(r.country) });
      s.setData(r.history.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }
    chart.timeScale().fitContent();
  }, [rows, hidden]);

  return <div ref={ref} className="w-full" style={{ height }} data-testid="yield-overlay" />;
}
