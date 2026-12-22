"use client";

import { useMemo, useState } from "react";
import { ExternalLink, Loader2, Newspaper } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { Asset } from "@/data/types";
import { useNews } from "@/hooks/useNews";
import { cn } from "@/lib/cn";
import { mergeAsset } from "@/lib/market/mergeAsset";
import { resolveAssetMeta } from "@/lib/market/symbols";
import type { NewsItem, NewsScope } from "@/lib/news/service";
import { summarizeNewsSources } from "@/lib/news/sourceStatus";
import type { NewsSentiment } from "@/lib/news/sentiment";
import { useMarketStore } from "@/store/useMarketStore";

export type NewsFilter = "ALL" | "POSITIF" | "NEGATIF" | "ACTIVE";

const FILTERS: { id: NewsFilter; label: string }[] = [
  { id: "ALL", label: "Semua" },
  { id: "POSITIF", label: "Positif" },
  { id: "NEGATIF", label: "Negatif" },
  { id: "ACTIVE", label: "Aset Aktif" },
];

const TONE: Record<NewsSentiment, "up" | "down" | "neutral"> = { POSITIF: "up", NEGATIF: "down", NETRAL: "neutral" };

/** Filter murni (dipakai panel & test). */
export function filterNews(items: readonly NewsItem[], filter: NewsFilter, activeKey: string | null): NewsItem[] {
  if (filter === "ALL") return [...items];
  if (filter === "ACTIVE") return activeKey ? items.filter((n) => n.tickers.includes(activeKey)) : [];
  return items.filter((n) => n.sentiment === filter);
}

const timeAgo = (iso: string | null, now = Date.now()) => {
  if (!iso) return "";
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (m < 60) return `${m} mnt`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} jam` : `${Math.round(h / 24)} hari`;
};

interface NewsSentimentPanelProps {
  scope: NewsScope;
  activeKey: string | null;
  onSelect: (asset: Asset) => void;
}

/** Radar berita RSS + proporsi sentimen, filter, dan tag ticker yang bisa diklik. */
export function NewsSentimentPanel({ scope, activeKey, onSelect }: NewsSentimentPanelProps) {
  const { data, loading, error } = useNews(scope);
  const quotes = useMarketStore((s) => s.quotesByKey);
  const [filter, setFilter] = useState<NewsFilter>("ALL");
  const items = useMemo(() => filterNews(data?.items ?? [], filter, activeKey), [data, filter, activeKey]);
  const counts = data?.counts ?? { POSITIF: 0, NETRAL: 0, NEGATIF: 0 };
  const total = counts.POSITIF + counts.NETRAL + counts.NEGATIF;
  const share = (n: number) => (total > 0 ? (n / total) * 100 : 0);
  const openTicker = (key: string) => {
    const [market, symbol] = key.split(":");
    const meta = resolveAssetMeta(market, symbol);
    if (meta) onSelect(mergeAsset(meta, quotes[key]));
  };
  const sourceSummary = data ? summarizeNewsSources(data.sources, data.sourcesFailed) : null;

  return (
    <section className="rounded-md border border-line bg-panel" data-testid="news-panel" aria-label="Radar Berita & Sentimen">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <Newspaper className="h-3.5 w-3.5 text-accent" />
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-fg">Radar Berita & Sentimen</h2>
        {loading && <Loader2 className="h-3 w-3 animate-spin text-subtle" aria-label="memuat" />}
        <div className="ml-auto flex gap-0.5 rounded-sm border border-line bg-panel-2 p-0.5" role="group" aria-label="Filter berita" data-testid="news-filter">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn("rounded-[3px] px-1.5 py-px text-[10px]", filter === f.id ? "bg-accent-soft text-accent" : "text-muted hover:text-fg")}
            >
              {f.label}
            </button>
          ))}
        </div>
      </header>

      <div className="space-y-1 px-3 pt-2">
        <div className="flex h-2 overflow-hidden rounded-full bg-hover" data-testid="news-sentiment-bar" role="img" aria-label={`Positif ${counts.POSITIF}, netral ${counts.NETRAL}, negatif ${counts.NEGATIF}`}>
          <div className="h-full bg-up" style={{ width: `${share(counts.POSITIF)}%` }} data-part="POSITIF" />
          <div className="h-full bg-subtle/60" style={{ width: `${share(counts.NETRAL)}%` }} data-part="NETRAL" />
          <div className="h-full bg-down" style={{ width: `${share(counts.NEGATIF)}%` }} data-part="NEGATIF" />
        </div>
        <p className="num text-[10px] text-muted" data-testid="news-counts">
          <span className="text-up">{counts.POSITIF} positif</span> · {counts.NETRAL} netral · <span className="text-down">{counts.NEGATIF} negatif</span>
          {sourceSummary && (
            <>
              {" · "}
              <span
                title={sourceSummary.title}
                data-testid="news-sources"
                data-failed={sourceSummary.failedNames.length}
                className={cn("cursor-help underline decoration-dotted underline-offset-2", sourceSummary.failedNames.length > 0 && "text-warn")}
              >
                {sourceSummary.ok}/{sourceSummary.total} sumber
              </span>
            </>
          )}
        </p>
      </div>

      <ul className="scrollbar-thin max-h-80 divide-y divide-line overflow-y-auto" data-testid="news-list">
        {items.length === 0 && (
          <li className="px-3 py-3 text-[11px] text-muted" data-testid="news-empty">
            {loading ? "Memuat berita…" : error && !data ? "Berita belum bisa dimuat." : filter === "ACTIVE" ? "Belum ada berita yang menyebut aset aktif." : sourceSummary && sourceSummary.ok === 0 ? "Sumber RSS sedang tidak bisa dijangkau." : "Tidak ada berita untuk filter ini."}
          </li>
        )}
        {items.map((n) => (
          <li key={n.id} className="space-y-1 px-3 py-2" data-testid="news-item" data-sentiment={n.sentiment}>
            <div className="flex items-start gap-2">
              <span title={n.terms.length ? `Kata kunci: ${n.terms.join(", ")}` : "Tidak ada kata kunci sentimen"}>
                <Badge tone={TONE[n.sentiment]}>{n.sentiment}</Badge>
              </span>
              {/^https?:\/\//i.test(n.link) ? (
                <a href={n.link} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 text-xs leading-snug text-fg hover:text-accent" data-testid="news-link">
                  {n.title}
                  <ExternalLink className="ml-1 inline h-3 w-3 text-subtle" aria-hidden />
                </a>
              ) : (
                <span className="min-w-0 flex-1 text-xs leading-snug text-fg">{n.title}</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1 pl-[4.25rem] text-[10px] text-subtle">
              <span>{n.source}</span>
              {n.publishedAt && <span>· {timeAgo(n.publishedAt)} lalu</span>}
              {n.tickers.map((t) => (
                <button key={t} type="button" onClick={() => openTicker(t)} data-testid="news-ticker" data-key={t} className="rounded-sm border border-line px-1 text-[10px] font-semibold text-accent hover:bg-accent-soft">
                  {t.split(":")[1]}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="border-t border-line px-3 py-1.5 text-[10px] text-subtle">Sentimen dihitung otomatis dari kata kunci judul & ringkasan (ID/EN); bisa keliru membaca konteks. Bukan rekomendasi investasi.</p>
    </section>
  );
}
