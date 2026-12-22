"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, Search, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { IconButton } from "@/components/ui/IconButton";
import { MARKET_META, SEARCH_CATEGORIES, assetKey, type SearchCategoryId } from "@/data/mockMarketData";
import { useMergedAssets } from "@/hooks/useMarketData";
import { cn } from "@/lib/cn";
import { formatPct, trendClass } from "@/lib/format";
import { MAX_COMPARE, compareColor, useChartStore } from "@/store/useChartStore";
import { searchAssets } from "./CommandPalette";

interface CompareModalProps {
  open: boolean;
  onClose: () => void;
  /** Simbol utama chart (tidak bisa dipilih sebagai pembanding). */
  mainKey: string;
}

export function CompareModal({ open, onClose, mainKey }: CompareModalProps) {
  const compare = useChartStore((s) => s.compare);
  const addCompare = useChartStore((s) => s.addCompare);
  const removeCompare = useChartStore((s) => s.removeCompare);
  const all = useMergedAssets();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<SearchCategoryId>("ALL");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const results = useMemo(
    () => searchAssets(all, query, category).filter((a) => assetKey(a.market, a.symbol) !== mainKey).slice(0, 40),
    [all, query, category, mainKey],
  );
  const full = compare.length >= MAX_COMPARE;
  const byKey = Object.fromEntries(all.map((a) => [assetKey(a.market, a.symbol), a]));

  return (
    <Modal open={open} onClose={onClose} position="top" labelledBy="compare-title" className="max-w-lg">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <h2 id="compare-title" className="text-sm font-semibold text-fg">
            Compare symbol
          </h2>
          <p className="text-[11px] text-muted">Hingga {MAX_COMPARE} simbol pembanding · skala otomatis jadi persen.</p>
        </div>
        <IconButton label="Tutup" onClick={onClose}>
          <X className="h-4 w-4" />
        </IconButton>
      </div>

      <div className="flex min-h-9 flex-wrap items-center gap-1.5 border-b border-line px-4 py-2" data-testid="compare-selected">
        {compare.length === 0 && <span className="text-[11px] text-subtle">Belum ada pembanding.</span>}
        {compare.map((c, i) => (
          <span key={c.key} className="flex items-center gap-1 rounded-sm border border-line bg-panel-2 px-1.5 py-0.5 text-[11px] text-fg">
            <span className="h-2 w-2 rounded-full" style={{ background: compareColor(i) }} />
            <span className="num">{byKey[c.key]?.symbol ?? c.key}</span>
            <button type="button" aria-label={`Hapus ${c.key}`} onClick={() => removeCompare(c.key)} className="text-subtle hover:text-down">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <span className="num ml-auto text-[10px] text-subtle">
          {compare.length}/{MAX_COMPARE}
        </span>
      </div>

      <div className="flex items-center gap-2 border-b border-line px-4">
        <Search className="h-4 w-4 text-muted" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari simbol pembanding…"
          aria-label="Cari simbol pembanding"
          className="h-10 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-subtle"
        />
      </div>
      <div className="flex gap-1 border-b border-line px-4 py-2" role="tablist">
        {SEARCH_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={category === c.id}
            onClick={() => setCategory(c.id)}
            className={cn("h-6 rounded-sm px-2 text-[11px]", category === c.id ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg")}
          >
            {c.label}
          </button>
        ))}
      </div>

      <ul className="scrollbar-thin max-h-[45vh] overflow-y-auto py-1" aria-label="Hasil pencarian pembanding">
        {results.map((a) => {
          const key = assetKey(a.market, a.symbol);
          const chosen = compare.some((c) => c.key === key);
          return (
            <li key={key}>
              <button
                type="button"
                disabled={!chosen && full}
                onClick={() => (chosen ? removeCompare(key) : addCompare(key))}
                className="mx-1 flex w-[calc(100%-0.5rem)] items-center gap-3 rounded-md px-3 py-1.5 text-left hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="num w-24 text-xs font-semibold text-fg">{a.symbol}</span>
                <Badge>{MARKET_META[a.market].badge}</Badge>
                <span className="min-w-0 flex-1 truncate text-[11px] text-muted">{a.name}</span>
                <span className={cn("num text-[11px]", trendClass(a.changePct))}>{formatPct(a.changePct)}</span>
                {chosen ? <Check className="h-3.5 w-3.5 text-accent" /> : <Plus className="h-3.5 w-3.5 text-subtle" />}
              </button>
            </li>
          );
        })}
      </ul>
      {full && <p className="border-t border-line px-4 py-2 text-[11px] text-warn">Maksimal {MAX_COMPARE} pembanding. Hapus salah satu untuk menambah.</p>}
    </Modal>
  );
}
