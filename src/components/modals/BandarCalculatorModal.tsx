"use client";

import { useEffect, useMemo, useState } from "react";
import { Users, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import { analyzeBrokerSummary, buildSampleBrokerSummary, parseBrokerSummary, type BandarStatus, type BrokerNet } from "@/lib/quant/bandarCalculator";
import { cn } from "@/lib/cn";
import { formatNumber, trendClass } from "@/lib/format";

const STATUS_TONE: Record<BandarStatus, "up" | "down" | "neutral"> = {
  "BIG ACCUMULATION": "up",
  "NORMAL ACCUMULATION": "up",
  NEUTRAL: "neutral",
  "NORMAL DISTRIBUTION": "down",
  "BIG DISTRIBUTION": "down",
};

const bn = (v: number) => {
  const a = Math.abs(v);
  const s = a >= 1e12 ? `${formatNumber(a / 1e12, 2)} T` : a >= 1e9 ? `${formatNumber(a / 1e9, 2)} M` : a >= 1e6 ? `${formatNumber(a / 1e6, 2)} jt` : formatNumber(a, 0);
  return `${v < 0 ? "−" : ""}${s}`;
};

function BrokerTable({ title, rows, testId }: { title: string; rows: BrokerNet[]; testId: string }) {
  return (
    <div className="min-w-0">
      <h4 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-subtle">{title}</h4>
      <table className="w-full text-xs" data-testid={testId}>
        <thead>
          <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
            {["Broker", "Net", "Buy avg", "Sell avg"].map((h) => (
              <th key={h} className={cn("px-1.5 py-1 font-medium", h === "Broker" ? "text-left" : "text-right")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={4} className="px-1.5 py-2 text-center text-muted">
                —
              </td>
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.broker} className="border-b border-line/60 last:border-0" data-broker={r.broker}>
              <td className="num px-1.5 py-1 font-semibold text-fg">{r.broker}</td>
              <td className={cn("num px-1.5 py-1 text-right", trendClass(r.netVal))}>{bn(r.netVal)}</td>
              <td className="num px-1.5 py-1 text-right text-muted">{r.buyAvg ? formatNumber(r.buyAvg, 0) : "—"}</td>
              <td className="num px-1.5 py-1 text-right text-muted">{r.sellAvg ? formatNumber(r.sellAvg, 0) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface BandarCalculatorModalProps {
  open: boolean;
  onClose: () => void;
  /** Simbol aktif (label saja). */
  symbol?: string;
  /** Harga pasar saat ini untuk selisih vs rata-rata bandar. */
  currentPrice?: number | null;
}

/** Kalkulator Bandar: tempel broker summary (paste/CSV) → net buy/sell, konsentrasi Top 1/3/5, status, rata-rata bandar. */
export function BandarCalculatorModal({ open, onClose, symbol, currentPrice }: BandarCalculatorModalProps) {
  const [text, setText] = useState("");
  const [sample, setSample] = useState(false);
  const [price, setPrice] = useState<string>("");
  useEffect(() => {
    if (open) setPrice(currentPrice && currentPrice > 0 ? String(currentPrice) : "");
  }, [open, currentPrice]);

  const parsed = useMemo(() => parseBrokerSummary(text), [text]);
  const priceN = Number(price);
  const res = useMemo(() => (parsed.rows.length > 0 ? analyzeBrokerSummary({ symbol: symbol ?? "", rows: parsed.rows, source: "manual" }, priceN > 0 ? priceN : null) : null), [parsed, symbol, priceN]);

  return (
    <Modal open={open} onClose={onClose} labelledBy="bandar-title" className="max-w-3xl">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <Users className="h-4 w-4 text-accent" />
        <div className="min-w-0">
          <h2 id="bandar-title" className="text-sm font-semibold text-fg">
            Kalkulator Bandar {symbol ? `· ${symbol}` : ""}
          </h2>
          <p className="text-[11px] text-muted">Tempel broker summary: kolom Broker, BuyVal, BuyAvg, SellVal, SellAvg (tab, CSV, atau titik koma).</p>
        </div>
        <IconButton label="Tutup" onClick={onClose} className="ml-auto">
          <X className="h-4 w-4" />
        </IconButton>
      </div>
      <div className="scrollbar-thin max-h-[75vh] space-y-3 overflow-y-auto p-4">
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSample(false);
          }}
          rows={6}
          spellCheck={false}
          placeholder={"Broker\tBuyVal\tBuyAvg\tSellVal\tSellAvg\nBK\t185.400.000.000\t9.125\t62.100.000.000\t9.140"}
          data-testid="bandar-input"
          className="num w-full rounded-md border border-line bg-panel-2 p-2 text-xs text-fg outline-none focus:border-accent"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setText(buildSampleBrokerSummary(currentPrice));
              setSample(true);
            }}
            className="h-7 rounded-md border border-line px-2 text-xs text-fg hover:bg-hover"
          >
            Muat Contoh BBCA
          </button>
          <button type="button" onClick={() => setText("")} className="h-7 rounded-md border border-line px-2 text-xs text-muted hover:bg-hover hover:text-fg">
            Kosongkan
          </button>
          <label className="ml-auto flex items-center gap-1 text-[10px] uppercase tracking-wider text-subtle">
            Harga sekarang
            <input type="number" min={0} step="any" value={price} onChange={(e) => setPrice(e.target.value)} data-testid="bandar-price" className="num h-7 w-28 rounded-md border border-line bg-panel-2 px-1.5 text-xs text-fg outline-none focus:border-accent" />
          </label>
        </div>
        {sample && <p className="text-[11px] text-warn">Contoh berisi angka fiktif untuk uji kalkulator, bukan data broker BBCA sungguhan.</p>}
        {text.trim() && parsed.rows.length === 0 && <p className="text-xs text-down">Tidak ada baris yang terbaca. Pastikan 5 kolom: Broker, BuyVal, BuyAvg, SellVal, SellAvg.</p>}
        {parsed.skipped > 0 && <p className="text-[11px] text-muted">{parsed.skipped} baris dilewati karena formatnya tidak lengkap.</p>}

        {res && (
          <div className="space-y-3" data-testid="bandar-result">
            <div className="flex flex-wrap items-center gap-2">
              <span data-testid="bandar-status">
                <Badge tone={STATUS_TONE[res.status]}>{res.status}</Badge>
              </span>
              <span className="num text-[11px] text-muted">
                {parsed.rows.length} broker · beli {bn(res.totalBuyVal)} · jual {bn(res.totalSellVal)} · net Top 3 {res.top3NetRatioPct >= 0 ? "+" : "−"}
                {formatNumber(Math.abs(res.top3NetRatioPct), 1)}% dari nilai beli
              </span>
            </div>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-5" data-testid="bandar-kpis">
              {[
                ["Top 1", `${formatNumber(res.top1Pct, 1)}%`],
                ["Top 3", `${formatNumber(res.top3Pct, 1)}%`],
                ["Top 5", `${formatNumber(res.top5Pct, 1)}%`],
                ["Rata-rata bandar", res.bandarAvg ? formatNumber(res.bandarAvg, 0) : "—"],
                ["Harga vs bandar", res.priceVsBandarPct === null ? "—" : `${res.priceVsBandarPct >= 0 ? "+" : "−"}${formatNumber(Math.abs(res.priceVsBandarPct), 2)}%`],
              ].map(([k, v]) => (
                <div key={k} className="bg-panel px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-subtle">{k}</div>
                  <div className="num mt-0.5 text-sm font-semibold text-fg">{v}</div>
                </div>
              ))}
            </div>
            <p className="text-[10px] text-subtle">Top 1/3/5 = porsi net buy broker pembeli terbesar terhadap total net buy. Rata-rata bandar = harga beli rata-rata tertimbang Top 3 net buyer.</p>
            <div className="grid gap-4 md:grid-cols-2">
              <BrokerTable title="Top net buyer" rows={res.topBuyers} testId="bandar-buyers" />
              <BrokerTable title="Top net seller" rows={res.topSellers} testId="bandar-sellers" />
            </div>
          </div>
        )}
        <p className="border-t border-line pt-2 text-[10px] text-subtle">Analisis kuantitatif untuk riset &amp; edukasi, bukan rekomendasi beli/jual.</p>
      </div>
    </Modal>
  );
}
