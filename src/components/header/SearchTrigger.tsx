"use client";

import { Search } from "lucide-react";
import { Kbd } from "@/components/ui/Kbd";
import { useTerminalStore } from "@/store/useTerminalStore";

export function SearchTrigger() {
  const openSearch = useTerminalStore((s) => s.openSearch);
  return (
    <button
      type="button"
      onClick={() => openSearch("navigate")}
      className="flex h-8 w-9 shrink-0 items-center gap-2 rounded-md border border-line bg-panel-2 px-2 text-xs text-muted transition-colors hover:border-line-strong hover:text-fg focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent md:w-56"
      aria-label="Cari simbol (Ctrl+K)"
    >
      <Search className="h-3.5 w-3.5 shrink-0" />
      <span className="hidden flex-1 text-left md:inline">Search</span>
      <span className="hidden items-center gap-0.5 md:flex">
        <Kbd>Ctrl</Kbd>
        <Kbd>K</Kbd>
      </span>
    </button>
  );
}
