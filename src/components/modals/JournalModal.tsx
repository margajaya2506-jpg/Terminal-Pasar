"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpen, Download, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import type { MarketCode } from "@/data/types";
import { MARKET_CODES } from "@/lib/market/symbols";
import { useAsset } from "@/hooks/useMarketData";
import { bySymbol, byStyle, byTag, computeTradePnl, estimateFees, journalKpi, journalToCsv, tagHighlights, type JournalBreakdownRow } from "@/lib/journal/analytics";
import { JOURNAL_STYLES, JOURNAL_TAGS, type JournalSide, type JournalStyle } from "@/lib/journal/types";
import { cn } from "@/lib/cn";
import { formatNumber, trendClass } from "@/lib/format";
import { useChartStore } from "@/store/useChartStore";
import { useJournalStore } from "@/store/useJournalStore";
import { useTerminalStore } from "@/store/useTerminalStore";

type Tab = "summary" | "history" | "add";

const today = () => new Date().toISOString().slice(0, 10);
const pct = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatNumber(Math.abs(v), 2)}%`;
const num = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${formatNumber(Math.abs(v), Math.abs(v) >= 1000 ? 0 : 2)}`;
const pf = (r: { profitFactor: number | null; wins: number }) => (r.profitFactor === null ? (r.wins > 0 ? "∞" : "—") : formatNumber(r.profitFactor, 2));

function Kpi({ label, children, tone }: { label: string; children: React.ReactNode; tone?: string }) {
  return (
    <div className="bg-panel px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-subtle">{label}</div>
      <div className={cn("num mt-0.5 text-sm font-semibold text-fg", tone)}>{children}</div>
    </div>
  );
}

function BreakdownTable({ title, rows, testId }: { title: string; rows: JournalBreakdownRow[]; testId: string }) {
  return (
    <div>
      <h4 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-subtle">{title}</h4>
      <table className="w-full text-xs" data-testid={testId}>
        <thead>
          <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
            {["", "Trade", "W/L", "Win %", "PF", "Net PnL"].map((h) => (
              <th key={h} className={cn("px-1.5 py-1 font-medium", h === "" ? "text-left" : "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={6} className="px-1.5 py-3 text-center text-muted">
                Belum ada data.
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-line/60 last:border-0" data-row={r.key}>
              <td className="num px-1.5 py-1 text-fg">{r.key}</td>
              <td className="num px-1.5 py-1 text-right text-fg">{r.totalTrades}</td>
              <td className="num px-1.5 py-1 text-right">
                <span className="text-up">{r.wins}</span>/<span className="text-down">{r.losses}</span>
              </td>
              <td className="num px-1.5 py-1 text-right text-fg">{formatNumber(r.winRatePct, 1)}%</td>
              <td className="num px-1.5 py-1 text-right text-fg">{pf(r)}</td>
              <td className={cn("num px-1.5 py-1 text-right font-semibold", trendClass(r.totalNetPnl))}>{num(r.totalNetPnl)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface FormState {
  date: string;
  symbol: string;
  market: MarketCode;
  side: JournalSide;
  style: JournalStyle;
  entryPrice: string;
  exitPrice: string;
  qty: string;
  fees: string;
  feesEdited: boolean;
  tag: string;
  note: string;
}

/** Trading Journal: ringkasan & analytics, riwayat, form Catat Trade, dan Export CSV. Disimpan di localStorage. */
export function JournalModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const entries = useJournalStore((s) => s.entries);
  const add = useJournalStore((s) => s.add);
  const remove = useJournalStore((s) => s.remove);
  const activeKey = useTerminalStore((s) => s.activeKey);
  const asset = useAsset(activeKey);
  const liveSetup = useChartStore((s) => s.liveSetup);
  const [tab, setTab] = useState<Tab>("summary");
  const [error, setError] = useState<string | null>(null);

  const blank = (): FormState => {
    const [m, sym] = activeKey.split(":");
    const market = (asset?.market ?? m) as MarketCode;
    const setup = liveSetup && liveSetup.key === activeKey ? liveSetup : null;
    return {
      date: today(),
      symbol: asset?.symbol ?? sym ?? "",
      market,
      side: setup?.bias ?? "LONG",
      style: setup?.mode ?? "SWING",
      entryPrice: setup ? String(setup.entry) : asset && asset.last > 0 ? String(asset.last) : "",
      exitPrice: "",
      qty: market === "IDX" ? "100" : "1",
      fees: "",
      feesEdited: false,
      tag: JOURNAL_TAGS[0],
      note: "",
    };
  };
  const [form, setForm] = useState<FormState>(blank);
  useEffect(() => {
    if (open) {
      setForm(blank());
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeKey]);

  const kpi = useMemo(() => journalKpi(entries), [entries]);
  const styles = useMemo(() => byStyle(entries), [entries]);
  const tags = useMemo(() => byTag(entries), [entries]);
  const symbols = useMemo(() => bySymbol(entries), [entries]);
  const hi = useMemo(() => tagHighlights(entries), [entries]);

  const n = (s: string) => (s.trim() === "" ? NaN : Number(s));
  const entryN = n(form.entryPrice);
  const exitN = n(form.exitPrice);
  const qtyN = n(form.qty);
  const autoFees = Number.isFinite(entryN) && Number.isFinite(exitN) && Number.isFinite(qtyN) ? estimateFees(form.market, form.side, entryN, exitN, qtyN) : null;
  const feesN = form.feesEdited ? n(form.fees) : (autoFees ?? NaN);
  const preview = Number.isFinite(entryN) && Number.isFinite(exitN) && qtyN > 0 && Number.isFinite(feesN) ? computeTradePnl({ side: form.side, entryPrice: entryN, exitPrice: exitN, qty: qtyN, fees: feesN }) : null;

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const save = () => {
    if (!form.symbol.trim()) return setError("Simbol wajib diisi.");
    if (!(entryN > 0) || !(exitN > 0)) return setError("Harga entry dan exit harus lebih dari 0.");
    if (!(qtyN > 0)) return setError("Qty harus lebih dari 0.");
    if (form.market === "IDX" && qtyN % 100 !== 0) return setError("Qty saham IDX harus kelipatan 100 lembar (1 lot).");
    if (!(feesN >= 0)) return setError("Fee tidak valid.");
    const pnl = computeTradePnl({ side: form.side, entryPrice: entryN, exitPrice: exitN, qty: qtyN, fees: feesN });
    add({
      date: form.date || today(),
      symbol: form.symbol.trim().toUpperCase(),
      market: form.market,
      side: form.side,
      style: form.style,
      entryPrice: entryN,
      exitPrice: exitN,
      qty: qtyN,
      fees: feesN,
      netPnl: pnl.netPnl,
      returnPct: pnl.returnPct,
      tag: form.tag,
      note: form.note.trim(),
      source: "manual",
    });
    setError(null);
    setForm(blank());
    setTab("history");
  };

  const exportCsv = () => {
    // BOM agar Excel membaca UTF-8 dengan benar.
    const blob = new Blob(["\uFEFF" + journalToCsv(entries)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `trading-journal-${today()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const input = "num h-7 w-full rounded-md border border-line bg-panel-2 px-1.5 text-xs text-fg outline-none focus:border-accent";
  const label = "flex flex-col gap-0.5 text-[10px] uppercase tracking-wider text-subtle";

  return (
    <Modal open={open} onClose={onClose} labelledBy="journal-title" className="max-w-3xl">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <BookOpen className="h-4 w-4 text-accent" />
        <div className="min-w-0">
          <h2 id="journal-title" className="text-sm font-semibold text-fg">
            Trading Journal
          </h2>
          <p className="text-[11px] text-muted">{entries.length} trade tercatat · tersimpan di browser ini</p>
        </div>
        <button type="button" onClick={exportCsv} disabled={entries.length === 0} className="ml-auto flex h-7 items-center gap-1 rounded-md border border-line px-2 text-xs text-fg hover:bg-hover disabled:opacity-50">
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
        <IconButton label="Tutup" onClick={onClose}>
          <X className="h-4 w-4" />
        </IconButton>
      </div>
      <div className="flex items-center gap-1 border-b border-line px-4 py-2" role="tablist" aria-label="Journal">
        {(
          [
            ["summary", "Ringkasan & Analytics"],
            ["history", `Riwayat Trade (${entries.length})`],
            ["add", "+ Catat Trade"],
          ] as const
        ).map(([id, text]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn("h-7 rounded-md px-2.5 text-xs font-medium", tab === id ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg")}>
            {text}
          </button>
        ))}
      </div>

      <div className="scrollbar-thin max-h-[70vh] overflow-y-auto p-4">
        {tab === "summary" && (
          <div className="space-y-4" data-testid="journal-summary">
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4" data-testid="journal-kpis">
              <Kpi label="Total trade">{kpi.totalTrades}</Kpi>
              <Kpi label="Win / Loss">
                <span className="text-up">{kpi.wins}W</span> / <span className="text-down">{kpi.losses}L</span>
              </Kpi>
              <Kpi label="Win Rate">{formatNumber(kpi.winRatePct, 1)}%</Kpi>
              <Kpi label="Total Net PnL" tone={trendClass(kpi.totalNetPnl)}>
                {num(kpi.totalNetPnl)}
              </Kpi>
              <Kpi label="Profit Factor">{pf(kpi)}</Kpi>
              <Kpi label="Avg Win" tone="text-up">
                {pct(kpi.avgWinPct)}
              </Kpi>
              <Kpi label="Avg Loss" tone="text-down">
                {pct(kpi.avgLossPct)}
              </Kpi>
              <Kpi label="Tag terbaik / terburuk">
                <span className="text-[11px]">
                  <span className="text-up">{hi.bestTag?.key ?? "—"}</span> / <span className="text-down">{hi.worstTag?.key ?? "—"}</span>
                </span>
              </Kpi>
            </div>
            {entries.length === 0 && <p className="text-xs text-muted">Belum ada trade. Catat trade baru atau simpan hasil Bar Replay ke Journal.</p>}
            <div className="grid gap-4 md:grid-cols-2">
              <BreakdownTable title="Per gaya trading" rows={styles} testId="journal-by-style" />
              <BreakdownTable title="Per tag evaluasi" rows={tags} testId="journal-by-tag" />
            </div>
            <BreakdownTable title="Simbol teratas" rows={symbols} testId="journal-by-symbol" />
          </div>
        )}

        {tab === "history" && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-xs" data-testid="journal-history">
              <thead>
                <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
                  {["Tanggal", "Simbol", "Sisi", "Gaya", "Entry", "Exit", "Qty", "Fee", "Net PnL", "Return", "Tag", ""].map((h, i) => (
                    <th key={i} className={cn("px-1.5 py-1 font-medium", i < 4 || i === 10 ? "text-left" : "text-right")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {entries.length === 0 && (
                  <tr>
                    <td colSpan={12} className="px-2 py-6 text-center text-muted">
                      Belum ada trade.
                    </td>
                  </tr>
                )}
                {entries.map((e) => (
                  <tr key={e.id} className="border-b border-line/60 last:border-0" data-journal={e.id} title={e.note || undefined}>
                    <td className="num px-1.5 py-1 text-muted">{e.date}</td>
                    <td className="num px-1.5 py-1 font-semibold text-fg">{e.symbol}</td>
                    <td className="px-1.5 py-1">
                      <Badge tone={e.side === "LONG" ? "up" : "down"}>{e.side}</Badge>
                    </td>
                    <td className="px-1.5 py-1 text-muted">{e.style}</td>
                    <td className="num px-1.5 py-1 text-right text-fg">{formatNumber(e.entryPrice, e.market === "IDX" ? 0 : 4)}</td>
                    <td className="num px-1.5 py-1 text-right text-fg">{formatNumber(e.exitPrice, e.market === "IDX" ? 0 : 4)}</td>
                    <td className="num px-1.5 py-1 text-right text-fg">{formatNumber(e.qty, e.market === "CRYPTO" ? 4 : 0)}</td>
                    <td className="num px-1.5 py-1 text-right text-muted">{formatNumber(e.fees, 2)}</td>
                    <td className={cn("num px-1.5 py-1 text-right font-semibold", trendClass(e.netPnl))}>{num(e.netPnl)}</td>
                    <td className={cn("num px-1.5 py-1 text-right", trendClass(e.returnPct))}>{pct(e.returnPct)}</td>
                    <td className="px-1.5 py-1 text-muted">{e.tag || "—"}</td>
                    <td className="px-1.5 py-1 text-right">
                      <button type="button" onClick={() => remove(e.id)} aria-label={`Hapus trade ${e.symbol} ${e.date}`} className="text-subtle hover:text-down">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "add" && (
          <form
            className="space-y-3"
            data-testid="journal-form"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className={label}>
                Tanggal
                <input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} className={input} data-testid="jf-date" />
              </label>
              <label className={label}>
                Simbol
                <input value={form.symbol} onChange={(e) => set("symbol", e.target.value)} className={input} data-testid="jf-symbol" />
              </label>
              <label className={label}>
                Pasar
                <select value={form.market} onChange={(e) => set("market", e.target.value as MarketCode)} className={input} data-testid="jf-market">
                  {MARKET_CODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                Sisi
                <select value={form.side} onChange={(e) => set("side", e.target.value as JournalSide)} className={input} data-testid="jf-side">
                  <option value="LONG">LONG</option>
                  <option value="SHORT">SHORT</option>
                </select>
              </label>
              <label className={label}>
                Gaya
                <select value={form.style} onChange={(e) => set("style", e.target.value as JournalStyle)} className={input} data-testid="jf-style">
                  {JOURNAL_STYLES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                Entry
                <input type="number" step="any" min={0} value={form.entryPrice} onChange={(e) => set("entryPrice", e.target.value)} className={input} data-testid="jf-entry" />
              </label>
              <label className={label}>
                Exit
                <input type="number" step="any" min={0} value={form.exitPrice} onChange={(e) => set("exitPrice", e.target.value)} className={input} data-testid="jf-exit" />
              </label>
              <label className={label}>
                Qty {form.market === "IDX" ? "(lembar)" : ""}
                <input type="number" step="any" min={0} value={form.qty} onChange={(e) => set("qty", e.target.value)} className={input} data-testid="jf-qty" />
              </label>
              <label className={label}>
                Fee total
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={form.feesEdited ? form.fees : autoFees !== null ? String(autoFees) : ""}
                  placeholder="otomatis"
                  onChange={(e) => setForm((f) => ({ ...f, fees: e.target.value, feesEdited: e.target.value !== "" }))}
                  className={input}
                  data-testid="jf-fees"
                />
              </label>
              <label className={cn(label, "sm:col-span-3")}>
                Tag evaluasi
                <span className="flex flex-wrap gap-1" role="group" aria-label="Tag evaluasi">
                  {JOURNAL_TAGS.map((t) => (
                    <button key={t} type="button" aria-pressed={form.tag === t} onClick={() => set("tag", t)} className={cn("h-7 rounded-md border px-2 text-[11px] normal-case tracking-normal", form.tag === t ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:text-fg")}>
                      {t}
                    </button>
                  ))}
                </span>
              </label>
            </div>
            <label className={label}>
              Catatan
              <textarea value={form.note} onChange={(e) => set("note", e.target.value)} rows={2} className={cn(input, "h-auto py-1 normal-case tracking-normal")} data-testid="jf-note" />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className="h-8 rounded-md bg-accent px-4 text-xs font-semibold text-white hover:opacity-90" data-testid="jf-save">
                Simpan trade
              </button>
              {preview && (
                <span className="num text-xs text-muted" data-testid="jf-preview">
                  Net PnL <span className={cn("font-semibold", trendClass(preview.netPnl))}>{num(preview.netPnl)}</span> ({pct(preview.returnPct)}) · fee {formatNumber(feesN, 2)}
                </span>
              )}
              {error && (
                <span role="alert" className="text-xs text-down">
                  {error}
                </span>
              )}
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
