"use client";

import { APP_CONFIG } from "@/config/app.config";
import { cn } from "@/lib/cn";
import { describeFailedSymbols } from "@/lib/market/failedSymbols";
import { useMarketStore, type ClientFeedStatus } from "@/store/useMarketStore";

const VARIANTS: Record<ClientFeedStatus, { label: string; mode: string; dot: string; text: string; pulse: boolean }> = {
  live: { label: "LIVE", mode: APP_CONFIG.feedStatus.mode, dot: "bg-up", text: "text-up", pulse: true },
  partial: { label: "PARTIAL", mode: APP_CONFIG.feedStatus.mode, dot: "bg-warn", text: "text-warn", pulse: false },
  mock: { label: "OFFLINE", mode: "Mock", dot: "bg-subtle", text: "text-muted", pulse: false },
  loading: { label: "SYNC", mode: APP_CONFIG.feedStatus.mode, dot: "bg-subtle", text: "text-muted", pulse: true },
};

const wibFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: APP_CONFIG.timeZone,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export function formatWib(iso: string | null) {
  if (!iso) return "belum ada";
  return `${wibFormatter.format(new Date(iso)).replace(/\./g, ":")} ${APP_CONFIG.timeZoneLabel}`;
}

export function LiveIndicator() {
  const status = useMarketStore((s) => s.feedStatus);
  const lastUpdated = useMarketStore((s) => s.lastUpdated);
  const sources = useMarketStore((s) => s.sources);
  const fallbackKeys = useMarketStore((s) => s.fallbackKeys);
  const staleCount = useMarketStore((s) => s.staleKeys.length);
  const lastError = useMarketStore((s) => s.lastError);
  const v = VARIANTS[status];

  const conn = (ok: boolean | undefined) => (ok === undefined ? "menunggu" : ok ? "terhubung" : "tidak terhubung");
  const tooltip = [
    `Update terakhir: ${formatWib(lastUpdated)}`,
    `Binance: ${conn(sources?.binance)}`,
    `Yahoo Finance: ${conn(sources?.yahoo)}`,
    describeFailedSymbols(fallbackKeys),
    staleCount > 0 ? `${staleCount} simbol menampilkan harga live terakhir` : null,
    lastError ? `Proxy tidak terjangkau: ${lastError}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div
      role="status"
      aria-label={`Status feed: ${v.label} · ${v.mode}. ${tooltip}`}
      title={tooltip}
      className="hidden h-7 shrink-0 cursor-default items-center gap-1.5 rounded-md border border-line bg-panel-2 px-2 text-[10px] font-semibold tracking-wider text-muted sm:flex"
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", v.dot, v.pulse && "live-dot")} />
      <span className={v.text}>{v.label}</span>
      <span className="text-subtle">·</span>
      <span>{v.mode}</span>
    </div>
  );
}
