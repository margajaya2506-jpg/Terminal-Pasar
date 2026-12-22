"use client";

import { APP_CONFIG } from "@/config/app.config";

export function Brand({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex shrink-0 items-center gap-2 rounded-md px-1 py-1 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
      title={`${APP_CONFIG.name} — kembali ke Markets`}
    >
      <span className="num flex h-7 w-7 items-center justify-center rounded-md bg-accent text-[11px] font-bold text-white">
        {APP_CONFIG.shortName}
      </span>
      <span className="hidden text-sm font-semibold tracking-tight text-fg sm:inline">{APP_CONFIG.name}</span>
    </button>
  );
}
