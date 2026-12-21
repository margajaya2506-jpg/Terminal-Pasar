"use client";

import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/cn";

/** Tombol ikon kecil "buka Superchart" yang tidak ikut memicu klik baris/kartu. */
export function ChartIconButton({ symbol, onClick, className }: { symbol: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={`Buka Superchart ${symbol}`}
      aria-label={`Buka Superchart ${symbol}`}
      className={cn(
        "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line text-muted transition-colors hover:border-accent hover:text-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent",
        className,
      )}
    >
      <ArrowUpRight className="h-3.5 w-3.5" />
    </button>
  );
}
