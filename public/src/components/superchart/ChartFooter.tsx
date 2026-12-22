"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { APP_CONFIG } from "@/config/app.config";
import { cn } from "@/lib/cn";

import type { OhlcRange } from "@/data/types";
import { RANGE_LABEL, SUPERCHART_RANGES } from "@/lib/superchart/rangeInterval";

export interface ScaleOptions {
  log: boolean;
  auto: boolean;
}

interface ChartFooterProps {
  range: OhlcRange;
  scale: ScaleOptions;
  /** Skala dikunci ke Percentage karena ada simbol pembanding. */
  percentMode?: boolean;
  onRangeChange: (r: OhlcRange) => void;
  onScaleChange: (s: ScaleOptions) => void;
  onReset: () => void;
}

const timeFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: APP_CONFIG.timeZone,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

function WibClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="num flex items-center gap-1.5 text-[11px] text-muted" title={APP_CONFIG.timeZone}>
      <Clock className="h-3 w-3" />
      {now ? timeFormatter.format(now).replace(/\./g, ":") : "--:--:--"} {APP_CONFIG.timeZoneLabel}
    </span>
  );
}

export function ChartFooter({ range, scale, percentMode, onRangeChange, onScaleChange, onReset }: ChartFooterProps) {
  const pill = (active: boolean) =>
    cn(
      "num h-6 rounded-sm px-1.5 text-[11px] transition-colors",
      active ? "bg-accent-soft font-semibold text-accent" : "text-muted hover:bg-hover hover:text-fg",
    );

  return (
    <div className="scrollbar-thin flex h-9 shrink-0 items-center gap-2 overflow-x-auto border-t border-line bg-panel px-2">
      <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Rentang waktu">
        {SUPERCHART_RANGES.map((r) => (
          <button key={r} type="button" aria-pressed={r === range} onClick={() => onRangeChange(r)} className={pill(r === range)}>
            {RANGE_LABEL[r]}
          </button>
        ))}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-3">
        <WibClock />
        <span className="h-4 w-px bg-line" />
        <div className="flex items-center gap-0.5">
          {percentMode && (
            <span className="num rounded-sm bg-accent-soft px-1.5 text-[10px] leading-5 text-accent" title="Mode skala persen aktif karena ada simbol pembanding">
              %
            </span>
          )}
          <button type="button" title="Skala logaritmik" aria-pressed={scale.log} onClick={() => onScaleChange({ ...scale, log: !scale.log })} className={pill(scale.log)}>
            Log
          </button>
          <button type="button" title="Auto scale harga" aria-pressed={scale.auto} onClick={() => onScaleChange({ ...scale, auto: !scale.auto })} className={pill(scale.auto)}>
            Auto
          </button>
          <button type="button" title="Fit ulang chart & kembalikan skala Normal + Auto" onClick={onReset} className={pill(false)}>
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
