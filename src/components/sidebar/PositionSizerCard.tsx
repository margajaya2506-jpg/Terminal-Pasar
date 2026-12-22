"use client";

import { useMemo, useState } from "react";
import { Calculator, ChevronDown, ChevronUp, RotateCcw } from "lucide-react";
import type { Asset } from "@/data/types";
import { cn } from "@/lib/cn";
import { formatNumber, formatPrice, trendClass } from "@/lib/format";
import { calculatePositionSize, defaultFees } from "@/lib/quant/positionSizing";
import { sizerCurrency, useSizerStore } from "@/store/useSizerStore";

export interface SizerLevels {
  entry: number;
  stopLoss: number;
  target1: number;
  target2?: number | null;
}

interface PositionSizerCardProps {
  asset: Asset;
  levels: SizerLevels | null;
  /** Asal level, mis. "Auto Setup 5m · SCALP" atau "Quant harian". */
  sourceLabel: string;
}

type LevelField = "entry" | "stopLoss" | "target1" | "target2";
const FIELD_LABEL: Record<LevelField, string> = { entry: "Entry", stopLoss: "Stop loss", target1: "Target 1", target2: "Target 2" };

function Field({ label, value, onChange, testId, suffix }: { label: string; value: number | null | undefined; onChange: (v: number | null) => void; testId: string; suffix?: string }) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[10px] text-subtle">{label}</span>
      <span className="flex h-7 items-center rounded-md border border-line bg-panel pr-1.5 focus-within:border-accent">
        <input
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={value ?? ""}
          data-testid={testId}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "") return onChange(null);
            const n = Number(raw);
            if (Number.isFinite(n) && n >= 0) onChange(n);
          }}
          className="num h-full w-full min-w-0 bg-transparent px-1.5 text-xs text-fg outline-none"
        />
        {suffix && <span className="text-[10px] text-subtle">{suffix}</span>}
      </span>
    </label>
  );
}

function Out({ label, children, tone, testId }: { label: string; children: React.ReactNode; tone?: string; testId?: string }) {
  return (
    <div className="bg-panel-2 px-2 py-1.5" data-testid={testId}>
      <div className="text-[10px] text-subtle">{label}</div>
      <div className={cn("num text-xs font-semibold text-fg", tone)}>{children}</div>
    </div>
  );
}

/** Kalkulator Position Sizing & Lot: terisi otomatis dari level Auto Setup aktif, tetap bisa diedit manual. */
export function PositionSizerCard({ asset, levels, sourceLabel }: PositionSizerCardProps) {
  const [open, setOpen] = useState(true);
  const cur = sizerCurrency(asset.currency);
  const prefs = useSizerStore((s) => s.prefs[cur]);
  const setPrefs = useSizerStore((s) => s.setPrefs);
  // Edit manual berlaku sampai level sumber berubah (simbol/timeframe/mode baru) atau tombol reset ditekan.
  const basis = levels ? `${asset.market}:${asset.symbol}|${levels.entry}|${levels.stopLoss}|${levels.target1}|${levels.target2 ?? ""}` : "";
  const [edit, setEdit] = useState<{ basis: string; values: Partial<Record<LevelField, number | null>> }>({ basis: "", values: {} });
  const manual = edit.basis === basis ? edit.values : {};
  const val = (f: LevelField) => (f in manual ? manual[f] : levels?.[f]) ?? null;
  const setVal = (f: LevelField, v: number | null) => setEdit({ basis, values: { ...manual, [f]: v } });
  const edited = Object.keys(manual).length > 0;
  const fees = defaultFees(asset.market);

  const entry = val("entry");
  const stopLoss = val("stopLoss");
  const target1 = val("target1");
  const target2 = val("target2");
  const res = useMemo(
    () =>
      entry !== null && stopLoss !== null && target1 !== null
        ? calculatePositionSize({ capital: prefs.capital, riskPct: prefs.riskPct, entry, stopLoss, target1, target2, market: asset.market, ...fees })
        : null,
    [entry, stopLoss, target1, target2, prefs.capital, prefs.riskPct, asset.market, fees.buyFeePct, fees.sellFeePct], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const money = (v: number) => `${v < 0 ? "−" : v > 0 ? "+" : ""}${formatNumber(Math.abs(v), cur === "IDR" ? 0 : 2)}`;
  const plain = (v: number) => formatNumber(v, cur === "IDR" ? 0 : 2);
  const qtyText = res
    ? asset.market === "IDX"
      ? `${formatNumber(res.lots ?? 0, 0)} lot · ${formatNumber(res.qty, 0)} lembar`
      : `${formatNumber(res.qty, asset.market === "CRYPTO" ? 4 : asset.market === "US" ? 0 : 2)} unit`
    : "—";

  return (
    <div className="rounded-md border border-line bg-panel-2" data-testid="position-sizer">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 px-2.5 py-2 text-left">
        <Calculator className="h-3.5 w-3.5 text-accent" />
        <span className="text-[11px] font-semibold uppercase tracking-wider text-fg">Position Sizing &amp; Lot</span>
        <span className="ml-auto truncate text-[10px] text-subtle">{edited ? "manual" : sourceLabel}</span>
        {open ? <ChevronUp className="h-3.5 w-3.5 text-muted" /> : <ChevronDown className="h-3.5 w-3.5 text-muted" />}
      </button>
      {open && (
        <div className="space-y-2 border-t border-line p-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            <Field label={`Modal (${cur})`} value={prefs.capital} onChange={(v) => v !== null && v > 0 && setPrefs(cur, { capital: v })} testId="sizer-capital" />
            <Field label="Risiko / trade" value={prefs.riskPct} onChange={(v) => v !== null && v > 0 && v <= 100 && setPrefs(cur, { riskPct: v })} testId="sizer-risk" suffix="%" />
            {(["entry", "stopLoss", "target1", "target2"] as const).map((f) => (
              <Field key={f} label={f === "target2" ? `${FIELD_LABEL[f]} (opsional)` : FIELD_LABEL[f]} value={val(f)} onChange={(v) => setVal(f, v)} testId={`sizer-${f}`} />
            ))}
          </div>
          <div className="flex items-center justify-between text-[10px] text-subtle">
            <span>
              Fee beli {formatNumber(fees.buyFeePct, 2)}% · jual {formatNumber(fees.sellFeePct, 2)}%{asset.market === "IDX" ? " · 1 lot = 100 lembar" : ""}
            </span>
            {edited && levels && (
              <button type="button" onClick={() => setEdit({ basis: "", values: {} })} className="flex items-center gap-1 text-accent hover:underline">
                <RotateCcw className="h-3 w-3" /> Pakai level otomatis
              </button>
            )}
          </div>
          {!res ? (
            <p className="text-[11px] text-muted">Isi Entry, Stop loss, dan Target 1 untuk menghitung ukuran posisi.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line" data-testid="sizer-result">
                <Out label="Anggaran risiko" testId="sizer-budget">
                  {plain(res.maxRiskBudget)}
                </Out>
                <Out label={asset.market === "IDX" ? "Ukuran (lot)" : "Ukuran"} testId="sizer-qty">
                  {qtyText}
                </Out>
                <Out label="Biaya posisi" testId="sizer-cost">
                  {plain(res.positionCost)} <span className="text-[10px] font-normal text-muted">({formatNumber(res.capitalUsagePct, 1)}% modal)</span>
                </Out>
                <Out label="Rugi bersih bila SL" tone="text-down" testId="sizer-loss">
                  {money(res.estNetLossSL)}
                </Out>
                <Out label="Profit bersih TP1" tone={trendClass(res.estNetProfitTP1)} testId="sizer-tp1">
                  {money(res.estNetProfitTP1)}
                </Out>
                <Out label="Profit bersih TP2" tone={res.estNetProfitTP2 === null ? undefined : trendClass(res.estNetProfitTP2)} testId="sizer-tp2">
                  {res.estNetProfitTP2 === null ? "—" : money(res.estNetProfitTP2)}
                </Out>
              </div>
              {res.warning && (
                <p role="alert" className={cn("text-[11px]", res.qty > 0 ? "text-warn" : "text-down")} data-testid="sizer-warning">
                  {res.warning}
                </p>
              )}
              {res.qty > 0 && entry !== null && (
                <p className="num text-[10px] text-subtle">
                  {res.side} · {res.side === "LONG" ? "beli" : "jual"} di {formatPrice(asset, entry)} · risiko nyata {formatNumber(Math.abs(res.actualRiskPct), 2)}% modal
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
