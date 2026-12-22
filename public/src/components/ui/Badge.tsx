import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "neutral" | "accent" | "up" | "down" | "warn";

const TONES: Record<Tone, string> = {
  neutral: "border-line-strong text-muted bg-panel-2",
  accent: "border-accent/40 text-accent bg-accent-soft",
  up: "border-up/40 text-up bg-up-soft",
  down: "border-down/40 text-down bg-down-soft",
  warn: "border-warn/40 text-warn bg-warn/10",
};

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border px-1.5 py-px text-[10px] font-semibold uppercase leading-4 tracking-wide",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
