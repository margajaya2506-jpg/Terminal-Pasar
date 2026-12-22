"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useMarketStore } from "@/store/useMarketStore";

export const FLASH_MS = 600;

/** Sel harga yang berkedip hijau/merah ~600ms saat `last` berubah dari tick sebelumnya. */
export function PriceCell({ assetKey, text, className }: { assetKey: string; text: string; className?: string }) {
  const tick = useMarketStore((s) => s.ticks[assetKey]);
  const [flash, setFlash] = useState<"up" | "down" | null>(null);
  const seen = useRef(tick?.at);

  useEffect(() => {
    if (!tick || tick.at === seen.current) return;
    seen.current = tick.at;
    setFlash(tick.dir === 1 ? "up" : "down");
    const t = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(t);
  }, [tick]);

  return (
    <span
      data-flash={flash ?? undefined}
      className={cn(
        "num rounded-sm text-right text-fg transition-colors",
        flash === "up" && "price-flash-up",
        flash === "down" && "price-flash-down",
        className,
      )}
    >
      {text}
    </span>
  );
}
