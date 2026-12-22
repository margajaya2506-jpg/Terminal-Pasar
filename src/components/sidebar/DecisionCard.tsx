"use client";

import { AlertTriangle, CheckCircle2, ShieldCheck, Users, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { ComboSignalResult } from "@/lib/quant/comboSignal";
import type { DecisionResult, DecisionStatus, GateSeverity } from "@/lib/quant/decisionGate";
import type { MoneyFlowStatus, MoneyFlowSummary } from "@/lib/quant/moneyFlow";
import { VSA_LABEL } from "@/lib/quant/moneyFlow";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/format";

export const DECISION_TONE: Record<DecisionStatus, "up" | "warn" | "down"> = { LAYAK: "up", TUNGGU: "warn", HINDARI: "down" };
export const MONEY_FLOW_TONE: Record<MoneyFlowStatus, "up" | "neutral" | "down"> = { AKUMULASI: "up", NETRAL: "neutral", DISTRIBUSI: "down" };
export const EDU_DISCLAIMER = "Analisis kuantitatif untuk riset & edukasi, bukan rekomendasi beli/jual.";

const ICON: Record<GateSeverity, { Icon: typeof CheckCircle2; cls: string }> = {
  ok: { Icon: CheckCircle2, cls: "text-up" },
  warn: { Icon: AlertTriangle, cls: "text-warn" },
  block: { Icon: XCircle, cls: "text-down" },
};

const turnover = (v: number, currency: string) =>
  currency === "IDR" ? `Rp${formatNumber(v / 1e9, 2)} M` : `${formatNumber(v / 1e6, 2)} jt ${currency}`;

interface DecisionCardProps {
  decision: DecisionResult;
  moneyFlow: MoneyFlowSummary | null;
  currency: string;
  /** Asal level (mis. "Auto Setup 5m · SCALP"). */
  sourceLabel: string;
  onOpenBandar: () => void;
  /** Sinyal Combo 4-Way dari Quant harian (null = belum tersedia). */
  combo?: ComboSignalResult | null;
}

/** Kartu Keputusan Setup (LAYAK/TUNGGU/HINDARI) + checklist gate + Aliran Uang + tombol Kalkulator Bandar. */
export function DecisionCard({ decision, moneyFlow, currency, sourceLabel, onOpenBandar, combo }: DecisionCardProps) {
  return (
    <div className="space-y-2 rounded-md border border-line bg-panel-2 p-2.5" data-testid="decision-card" data-status={decision.status}>
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-3.5 w-3.5 text-accent" />
        <span className="text-[11px] font-semibold uppercase tracking-wider text-fg">Keputusan Setup</span>
        <span data-testid="decision-status" className="ml-auto">
          <Badge tone={DECISION_TONE[decision.status]}>{decision.status}</Badge>
        </span>
      </div>
      <p className="text-[11px] text-muted">
        {decision.summary} <span className="text-subtle">({sourceLabel})</span>
      </p>
      <ul className="space-y-1" data-testid="decision-gates">
        {decision.gates.map((g) => {
          const { Icon, cls } = ICON[g.severity];
          return (
            <li key={g.id} className="flex items-start gap-1.5 text-[11px]" data-gate={g.id} data-severity={g.severity}>
              <Icon className={cn("mt-px h-3.5 w-3.5 shrink-0", cls)} aria-label={g.severity === "ok" ? "lolos" : g.severity === "warn" ? "tahan" : "hindari"} />
              <span className="min-w-0">
                <span className="text-fg">{g.label}</span> <span className="text-muted">· {g.detail}</span>
              </span>
            </li>
          );
        })}
      </ul>

      {combo && (
        <div className="border-t border-line pt-2" data-testid="combo-signal" data-score={combo.score}>
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-wider text-subtle">Sinyal Combo 4-Way</span>
            <span className="ml-auto">
              <Badge tone={combo.score === 4 ? "up" : combo.score === 3 ? "accent" : combo.score === 2 ? "warn" : "neutral"}>{combo.label}</Badge>
            </span>
          </div>
          <ul className="mt-1 space-y-0.5">
            {combo.pillars.map((p) => (
              <li key={p.id} className="flex items-start gap-1.5 text-[11px]" data-pillar={p.id} data-passed={p.passed}>
                {p.passed ? <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0 text-up" aria-label="lolos" /> : <XCircle className="mt-px h-3.5 w-3.5 shrink-0 text-subtle" aria-label="belum" />}
                <span className="min-w-0">
                  <span className="text-fg">{p.label}</span>
                  {p.isProxy && <span className="ml-1 rounded-sm border border-line px-1 text-[9px] text-subtle">proxy</span>} <span className="text-muted">· {p.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="border-t border-line pt-2" data-testid="money-flow">
        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-wider text-subtle">Aliran Uang</span>
          {moneyFlow ? (
            <span data-testid="money-flow-status">
              <Badge tone={MONEY_FLOW_TONE[moneyFlow.status]}>{moneyFlow.status}</Badge>
            </span>
          ) : (
            <span className="text-[11px] text-muted">butuh OHLCV harian live (≥ 21 bar)</span>
          )}
          {moneyFlow && <span className="num ml-auto text-[10px] text-subtle">skor {moneyFlow.score}</span>}
        </div>
        {moneyFlow && (
          <div className="num mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] text-muted">
            <span>
              CMF20 <span className="text-fg">{moneyFlow.cmf20 >= 0 ? "+" : "−"}{formatNumber(Math.abs(moneyFlow.cmf20), 2)}</span>
            </span>
            <span>
              OBV <span className="text-fg">{moneyFlow.obvTrend}</span>
              {moneyFlow.obvDivergence !== "NONE" && <span className={moneyFlow.obvDivergence === "BULLISH" ? "text-up" : "text-down"}> · div {moneyFlow.obvDivergence.toLowerCase()}</span>}
            </span>
            <span className="col-span-2">
              VSA <span className="text-fg">{VSA_LABEL[moneyFlow.vsaSignal]}</span> · vol {formatNumber(moneyFlow.relVol, 2)}×
            </span>
            <span className="col-span-2">Transaksi rata-rata {turnover(moneyFlow.avgDailyTurnover, currency)}/hari</span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-line pt-2">
        <button type="button" onClick={onOpenBandar} className="flex h-7 items-center gap-1 rounded-md border border-line-strong px-2 text-xs font-medium text-fg hover:border-accent hover:text-accent">
          <Users className="h-3.5 w-3.5" /> Kalkulator Bandar
        </button>
      </div>
      <p className="text-[10px] text-subtle" data-testid="edu-disclaimer">
        {EDU_DISCLAIMER}
      </p>
    </div>
  );
}
