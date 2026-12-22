"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";

/** Deretan tombol pilihan (tab/segmen) bergaya terminal. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  size = "sm",
}: {
  options: readonly { id: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  size?: "sm" | "xs";
}) {
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-0.5 rounded-md border border-line bg-panel-2 p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={o.id === value}
          onClick={() => onChange(o.id)}
          className={cn(
            "rounded-sm px-2 font-medium",
            size === "sm" ? "h-6 text-[11px]" : "h-5 text-[10px]",
            o.id === value ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Badge sumber data: LIVE bila adapter publik dipakai, selain itu CONTOH. */
export function SourceBadge({ source }: { source: string | undefined }) {
  if (!source) return null;
  const live = source !== "fallback";
  return (
    <span data-testid="macro-source" title={live ? `Sumber: ${source}` : "Dataset cadangan (perkiraan/contoh)"}>
      <Badge tone={live ? "accent" : "neutral"}>{live ? source.toUpperCase() : "CONTOH"}</Badge>
    </span>
  );
}

export function MacroLoading({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-3" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-5 w-full" />
      ))}
    </div>
  );
}

export function MacroError({ message }: { message: string }) {
  return <p className="p-3 text-xs text-down">Gagal memuat data macro ({message}).</p>;
}

export const fmt = (v: number | null | undefined, d = 2, suffix = "") =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}${suffix}`;

export const fmtSigned = (v: number | null | undefined, d = 2, suffix = "") =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt(Math.abs(v), d, suffix)}`;
