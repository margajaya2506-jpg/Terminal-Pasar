"use client";

import { APP_CONFIG } from "@/config/app.config";
import type { MarketScopeId } from "@/data/types";
import { Kbd } from "@/components/ui/Kbd";
import { useTerminalStore } from "@/store/useTerminalStore";

type FooterLink = { label: string; action: () => void; hint?: React.ReactNode };

interface TerminalFooterProps {
  currentScope: MarketScopeId;
  onScopeChange: (scope: MarketScopeId) => void;
  onOpenSuperchart: () => void;
}

/** Gulir ke seksi Markets; bila perlu pindah scope dulu lalu tunggu render. */
export function scrollToSection(sectionId: string, attempts = 10) {
  const el = typeof document !== "undefined" ? document.getElementById(`section-${sectionId}`) : null;
  if (el) {
    el.scrollIntoView?.({ behavior: "smooth", block: "start" });
    return true;
  }
  if (attempts > 0 && typeof requestAnimationFrame !== "undefined") requestAnimationFrame(() => scrollToSection(sectionId, attempts - 1));
  return false;
}

export function TerminalFooter({ currentScope, onScopeChange, onOpenSuperchart }: TerminalFooterProps) {
  const openSearch = useTerminalStore((s) => s.openSearch);
  const toggleTheme = useTerminalStore((s) => s.toggleTheme);
  const theme = useTerminalStore((s) => s.theme);

  const goSection = (scope: MarketScopeId, sectionId: string) => () => {
    if (currentScope !== scope) onScopeChange(scope);
    scrollToSection(sectionId);
  };
  const goScope = (scope: MarketScopeId) => () => {
    onScopeChange(scope);
    // Kontainer gulir utama adalah <main>, bukan window.
    if (typeof document !== "undefined") document.querySelector("main")?.scrollTo?.({ top: 0 });
  };

  const columns: { title: string; links: FooterLink[] }[] = [
    {
      title: "Markets",
      links: [
        { label: "Supercharts", action: onOpenSuperchart },
        { label: "IDX Stocks", action: goScope("IDX") },
        { label: "US Equities", action: goScope("US") },
        { label: "Crypto Spot", action: goScope("CRYPTO") },
        { label: "Commodities", action: goScope("COMMODITIES") },
        { label: "FX Currencies", action: goScope("FX") },
        { label: "Gov Bonds", action: goScope("BONDS") },
      ],
    },
    {
      title: "Quant Engine",
      links: [
        { label: "Market Breadth & Pulse", action: goSection("ALL", "all-pulse") },
        { label: "Top Quant Setups", action: goSection("ALL", "all-setups") },
        { label: "World Indices", action: goSection("MACRO", "macro-indices") },
        { label: "World Biggest Companies", action: goSection("ALL", "all-world-biggest") },
      ],
    },
    {
      title: "Macro & Calendars",
      links: [
        { label: "Bond Yield Overlay", action: goSection("ALL", "all-bond-yields") },
        { label: "Global Economy GDP", action: goSection("ALL", "all-global-economy") },
        { label: "Global Inflation Map", action: goSection("ALL", "all-inflation-map") },
        { label: "Earnings & IPO", action: goSection("ALL", "all-earnings-ipo") },
        { label: "Economic Calendar", action: goSection("ALL", "all-economic-calendar") },
      ],
    },
    {
      title: "Terminal",
      links: [
        { label: "Symbol Search", action: () => openSearch("navigate"), hint: <Kbd>Ctrl K</Kbd> },
        { label: theme === "dark" ? "Toggle Light Mode" : "Toggle Dark Mode", action: toggleTheme },
      ],
    },
  ];

  return (
    <footer className="mt-2 border-t border-line pt-5" data-testid="terminal-footer">
      <div className="grid grid-cols-2 gap-6 @3xl:grid-cols-4">
        {columns.map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <h4 className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-subtle">{col.title}</h4>
            <ul className="space-y-1.5">
              {col.links.map((l) => (
                <li key={l.label}>
                  <button type="button" onClick={l.action} className="flex items-center gap-2 text-left text-xs text-muted hover:text-accent">
                    {l.label}
                    {l.hint}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="mt-6 space-y-1.5 border-t border-line pt-4 pb-2 text-[10px] leading-relaxed text-subtle">
        <p>
          <span className="font-semibold text-muted">Sumber data:</span> harga dari Binance & Yahoo Finance (bisa tertunda; memakai data cadangan
          bila tidak tersedia). GDP & CPI dari World Bank, yield US Treasury dari FRED (bila API key diisi); selain itu dataset cadangan
          berlabel CONTOH. Kalender earnings, IPO, dan ekonomi masih data contoh. Peta: Natural Earth via world-atlas. Chart: TradingView
          Lightweight Charts.
        </p>
        <p>
          <span className="font-semibold text-muted">Disclaimer:</span> {APP_CONFIG.name} adalah alat riset kuantitatif untuk edukasi, bukan
          rekomendasi investasi. Skor, probabilitas, level setup, dan backtest dihitung dari model dan data historis, tidak menjamin hasil di
          masa depan. Keputusan transaksi sepenuhnya tanggung jawab pengguna.
        </p>
        <p>© {new Date().getFullYear()} {APP_CONFIG.name}</p>
      </div>
    </footer>
  );
}
