"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Search, Star, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { IconButton } from "@/components/ui/IconButton";
import { INDICATOR_CATALOG, type IndicatorCategory, type IndicatorDef, type IndicatorKind } from "@/lib/ta/catalog";
import { cn } from "@/lib/cn";
import { isFeatureOn, useChartStore } from "@/store/useChartStore";

type Side = "favorites" | IndicatorCategory;
type Tab = "all" | IndicatorKind;

const SIDES: { id: Side; label: string }[] = [
  { id: "favorites", label: "★ Favorites" },
  { id: "technicals", label: "Technicals" },
  { id: "fundamentals", label: "Fundamentals" },
  { id: "kejora", label: "Kejora Quant" },
];

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "indicators", label: "Indicators" },
  { id: "strategies", label: "Strategies" },
  { id: "profiles", label: "Profiles" },
  { id: "patterns", label: "Patterns" },
];

/** Filter katalog sesuai kategori kiri, tab atas, dan pencarian. */
export function filterCatalog(catalog: readonly IndicatorDef[], side: Side, tab: Tab, query: string, favorites: readonly string[]) {
  const q = query.trim().toLowerCase();
  return catalog.filter(
    (d) =>
      (side === "favorites" ? favorites.includes(d.id) : d.category === side) &&
      (tab === "all" || d.kind === tab) &&
      (!q || d.name.toLowerCase().includes(q) || d.short.toLowerCase().includes(q) || d.description.toLowerCase().includes(q)),
  );
}

export function IndicatorsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const active = useChartStore((s) => s.activeIndicators);
  const favorites = useChartStore((s) => s.favoriteIndicators);
  const toggle = useChartStore((s) => s.toggleIndicator);
  const toggleFav = useChartStore((s) => s.toggleFavoriteIndicator);
  const coneEnabled = useChartStore((s) => s.coneEnabled);
  const autoSetupEnabled = useChartStore((s) => s.autoSetupEnabled);
  const toggleFeature = useChartStore((s) => s.toggleFeature);
  const [side, setSide] = useState<Side>("technicals");
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const items = useMemo(() => filterCatalog(INDICATOR_CATALOG, side, tab, query, favorites), [side, tab, query, favorites]);

  return (
    <Modal open={open} onClose={onClose} position="top" labelledBy="indicators-title" className="max-w-3xl">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <h2 id="indicators-title" className="text-sm font-semibold text-fg">
          Indicators
        </h2>
        <div className="flex h-8 flex-1 items-center gap-2 rounded-md border border-line bg-panel-2 px-2 focus-within:border-accent">
          <Search className="h-3.5 w-3.5 text-subtle" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari indikator…"
            aria-label="Cari indikator"
            className="h-full flex-1 bg-transparent text-xs text-fg outline-none placeholder:text-subtle"
          />
        </div>
        <IconButton label="Tutup" onClick={onClose}>
          <X className="h-4 w-4" />
        </IconButton>
      </div>

      <div className="flex min-h-[360px]">
        <nav className="w-40 shrink-0 border-r border-line p-2" aria-label="Kategori indikator">
          {SIDES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-current={side === s.id ? "true" : undefined}
              onClick={() => setSide(s.id)}
              className={cn(
                "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs",
                side === s.id ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-hover hover:text-fg",
              )}
            >
              {s.label}
              <span className="num text-[10px] text-subtle">
                {s.id === "favorites" ? favorites.length : INDICATOR_CATALOG.filter((d) => d.category === s.id).length}
              </span>
            </button>
          ))}
        </nav>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex gap-1 border-b border-line px-3 py-2" role="tablist" aria-label="Jenis">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn("h-6 rounded-sm px-2 text-[11px]", tab === t.id ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg")}
              >
                {t.label}
              </button>
            ))}
          </div>

          <ul className="scrollbar-thin max-h-[52vh] flex-1 overflow-y-auto p-1" data-testid="indicator-list">
            {items.length === 0 && <li className="px-3 py-10 text-center text-xs text-muted">Tidak ada item di sini.</li>}
            {items.map((d) => {
              const on = d.feature ? isFeatureOn({ coneEnabled, autoSetupEnabled }, d.feature) : active.includes(d.id);
              const feature = d.feature;
              const fav = favorites.includes(d.id);
              return (
                <li key={d.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-hover" data-indicator={d.id}>
                  <button
                    type="button"
                    onClick={() => toggleFav(d.id)}
                    aria-label={fav ? `Hapus ${d.short} dari favorit` : `Favoritkan ${d.short}`}
                    className={fav ? "text-warn" : "text-subtle hover:text-fg"}
                  >
                    <Star className={cn("h-3.5 w-3.5", fav && "fill-warn")} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-xs font-medium text-fg">{d.name}</span>
                      <span className="text-[10px] text-subtle">{d.pane === "overlay" ? "Overlay" : "Pane"}</span>
                    </div>
                    <p className="truncate text-[11px] text-muted">{d.description}</p>
                  </div>
                  {d.available ? (
                    <button
                      type="button"
                      onClick={() => (feature ? toggleFeature(feature) : toggle(d.id))}
                      aria-pressed={on}
                      className={cn(
                        "flex h-6 shrink-0 items-center gap-1 rounded-md border px-2 text-[11px] font-medium",
                        on ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:border-line-strong hover:text-fg",
                      )}
                    >
                      {on ? (
                        <>
                          <Check className="h-3 w-3" /> Aktif
                        </>
                      ) : (
                        "Tambah"
                      )}
                    </button>
                  ) : (
                    <Badge tone="warn">{d.phase ?? "Segera"}</Badge>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
