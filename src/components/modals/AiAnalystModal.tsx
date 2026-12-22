"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, FileText, Loader2, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import { getQuantProfile, type Asset } from "@/data/mockMarketData";
import type { QuantResponse } from "@/data/types";
import { useFundamentals } from "@/hooks/useFundamentals";
import { useAsset } from "@/hooks/useMarketData";
import { useMarketRegime } from "@/hooks/useMarketRegime";
import { useNews } from "@/hooks/useNews";
import { useQuant } from "@/hooks/useQuant";
import { AI_DISCLAIMER, SAMPLE_FINANCIAL_TEXT, type AnalystContext, type AnalystReport } from "@/lib/ai/analyst";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/format";
import type { FundamentalsResponse } from "@/lib/market/fundamentals";
import type { NewsResponse } from "@/lib/news/service";
import { evaluateDecision } from "@/lib/quant/decisionGate";
import { useAiAnalystStore } from "@/store/useAiAnalystStore";
import { useChartStore, type LiveSetup } from "@/store/useChartStore";
import { useTerminalStore } from "@/store/useTerminalStore";

/** Susun konteks nyata aset untuk POST /api/ai/analyze (murni; dipakai modal & test). */
export function buildAnalystContext(input: {
  asset: Asset;
  quant: QuantResponse | null;
  liveSetup: LiveSetup | null;
  fundamentals: FundamentalsResponse | null;
  news: NewsResponse | null;
  regime: string | null;
}): AnalystContext {
  const { asset, quant, liveSetup, fundamentals, news, regime } = input;
  const key = `${asset.market}:${asset.symbol}`;
  const live = quant?.status === "live" ? quant : null;
  const profile = quant?.profile ?? getQuantProfile(key, asset.last);
  const levels = liveSetup ?? profile?.levels ?? null;
  const bias = liveSetup?.bias ?? profile?.bias;
  const decision =
    levels && bias
      ? evaluateDecision({
          market: asset.market,
          setup: { bias, autoBias: liveSetup?.autoBias ?? profile?.bias ?? bias, entry: levels.entry, stopLoss: levels.stopLoss, target1: levels.target1 },
          mtfAlignment: liveSetup?.htf?.alignment ?? null,
          moneyFlow: live?.moneyFlow ?? null,
          araArb: live?.araArb ?? null,
          marketRegime: asset.market === "IDX" ? ((regime as never) ?? null) : null,
        })
      : null;
  const related = (news?.items ?? []).filter((n) => n.tickers.includes(key)).slice(0, 8);
  return {
    symbol: asset.symbol,
    market: asset.market,
    name: asset.name,
    currency: asset.currency,
    price: asset.last > 0 ? asset.last : null,
    changePct: Number.isFinite(asset.changePct) ? asset.changePct : null,
    quant: profile
      ? { score: profile.stats.score, grade: profile.pattern.grade, bias: profile.bias, pattern: profile.pattern.code, mlWinProb: profile.mlWinProb, baseRate: profile.baseRate, riskReward: profile.stats.riskReward }
      : null,
    moneyFlow: live?.moneyFlow ? { status: live.moneyFlow.status, score: live.moneyFlow.score, cmf20: live.moneyFlow.cmf20 } : null,
    decision: decision ? { status: decision.status, summary: decision.summary, failed: decision.gates.filter((g) => !g.passed).map((g) => `${g.label}: ${g.detail}`) } : null,
    combo: live?.combo ? { score: live.combo.score, label: live.combo.label, pillars: live.combo.pillars.map((p) => ({ label: p.label, passed: p.passed })) } : null,
    fundamentals: fundamentals?.fundamentals ?? null,
    health: fundamentals ? { label: fundamentals.health.label, flags: fundamentals.health.flags.map((f) => f.text) } : null,
    dividends: fundamentals
      ? { dividendYieldPct: fundamentals.corporateActions.dividendYieldPct, ttmDividend: fundamentals.corporateActions.ttmDividend, frequencyPerYear: fundamentals.corporateActions.frequencyPerYear, lastExDate: fundamentals.corporateActions.lastExDate }
      : null,
    headlines: related.map((n) => ({ title: n.title, sentiment: n.sentiment, source: n.source })),
    levels: levels ? { entry: levels.entry, stopLoss: levels.stopLoss, target1: levels.target1, target2: liveSetup?.target2 ?? null, source: liveSetup ? `Auto Setup ${liveSetup.interval}${liveSetup.lockedAt ? " (terkunci)" : ""}` : "Quant harian" } : null,
    marketRegime: asset.market === "IDX" ? regime : null,
  };
}

async function postAnalyze(body: unknown, signal: AbortSignal): Promise<AnalystReport> {
  const res = await fetch("/api/ai/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  const data = (await res.json().catch(() => null)) as (AnalystReport & { error?: string }) | null;
  if (!res.ok || !data || data.error) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data;
}

function ReportView({ report, decimals }: { report: AnalystReport; decimals: number }) {
  const p = (v: number) => formatNumber(v, decimals);
  const pct = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? "—" : `${formatNumber(v, d)}%`);
  return (
    <div className="space-y-3 text-xs" data-testid="ai-report" data-provider={report.provider}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={report.provider === "local" ? "neutral" : "accent"}>{report.provider === "local" ? "LOKAL" : report.provider.toUpperCase()}</Badge>
        <span className="text-[11px] text-muted" data-testid="ai-mode-label">
          {report.label}
        </span>
      </div>
      {report.note && <p className="text-[11px] text-warn">{report.note}</p>}
      <section>
        <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-subtle">Ringkasan Eksekutif</h3>
        <p className="leading-relaxed text-fg" data-testid="ai-summary">
          {report.summary}
        </p>
      </section>
      {report.ratios && (
        <section data-testid="ai-ratios">
          <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-subtle">Rasio Otomatis</h3>
          <div className="grid grid-cols-3 gap-px overflow-hidden rounded-sm border border-line bg-line">
            {[
              ["Net margin", pct(report.ratios.netMarginPct)],
              ["ROE", pct(report.ratios.roePct)],
              ["DER", report.ratios.derX === null ? "—" : `${formatNumber(report.ratios.derX, 2)}×`],
              ["Growth pendapatan", pct(report.ratios.revenueGrowthPct)],
              ["Growth laba", pct(report.ratios.netIncomeGrowthPct)],
              ["Kas operasi / laba", report.ratios.cashConversion === null ? "—" : `${formatNumber(report.ratios.cashConversion, 2)}×`],
            ].map(([k, v]) => (
              <div key={k} className="bg-panel-2 px-2 py-1" data-ratio={k}>
                <div className="text-[9px] text-subtle">{k}</div>
                <div className="num font-semibold text-fg">{v}</div>
              </div>
            ))}
          </div>
        </section>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <section>
          <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-up">Kekuatan Utama</h3>
          <ul className="list-disc space-y-0.5 pl-4 text-fg" data-testid="ai-strengths">
            {report.strengths.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-down">Risiko & Perhatian</h3>
          <ul className="list-disc space-y-0.5 pl-4 text-fg" data-testid="ai-risks">
            {report.risks.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </section>
      </div>
      {report.levels && (
        <section data-testid="ai-levels">
          <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-subtle">Rencana Level</h3>
          <div className="num grid grid-cols-4 gap-1.5">
            {[
              ["Entry", p(report.levels.entry), "text-fg"],
              ["Stop loss", p(report.levels.stopLoss), "text-down"],
              ["Target 1", p(report.levels.target1), "text-up"],
              ["Target 2", report.levels.target2 === null ? "—" : p(report.levels.target2), "text-up"],
            ].map(([k, v, tone]) => (
              <div key={k} className="rounded-sm border border-line bg-panel-2 px-2 py-1">
                <div className="text-[9px] text-subtle">{k}</div>
                <div className={cn("font-semibold", tone)}>{v}</div>
              </div>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-muted">
            Risiko {formatNumber(report.levels.riskPct, 1)}% · R:R 1:{formatNumber(report.levels.rr1, 2)} · {report.levels.note}
          </p>
        </section>
      )}
      <p className="rounded-sm border border-line bg-panel-2 px-2 py-1.5 text-[10px] leading-relaxed text-subtle" data-testid="ai-disclaimer">
        <span className="font-semibold">Disclaimer Edukatif:</span> {report.disclaimer || AI_DISCLAIMER}
      </p>
    </div>
  );
}

/** Modal AI Analyst: AI Report Emiten (1 klik) & Pembaca Laporan Keuangan. */
export function AiAnalystModal() {
  const { open, tab, assetKey, setTab, close } = useAiAnalystStore();
  const activeKey = useTerminalStore((s) => s.activeKey);
  const key = assetKey ?? activeKey;
  const asset = useAsset(key);
  const quant = useQuant(open ? asset?.market : undefined, open ? asset?.symbol : undefined);
  const fundamentals = useFundamentals(asset?.market, asset?.symbol, open && (asset?.market === "IDX" || asset?.market === "US"));
  const newsScope = asset?.market === "IDX" ? "IDX" : asset?.market === "US" ? "US" : null;
  const news = useNews(open ? newsScope : null, asset?.symbol, asset?.market);
  const regime = useMarketRegime(open && asset?.market === "IDX");
  const liveSetup = useChartStore((s) => (s.liveSetup && s.liveSetup.key === key ? s.liveSetup : null));

  const [assetReport, setAssetReport] = useState<{ key: string; report: AnalystReport } | null>(null);
  const [finReport, setFinReport] = useState<AnalystReport | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    if (!open) abortRef.current?.abort();
  }, [open]);

  const run = useCallback(async (body: unknown, onDone: (r: AnalystReport) => void) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    try {
      onDone(await postAnalyze(body, controller.signal));
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Gagal menganalisis");
    } finally {
      if (abortRef.current === controller) setBusy(false);
    }
  }, []);

  const q = quant.data && quant.data.key === key ? quant.data : null;
  const analyzeAsset = () => {
    if (!asset) return;
    const context = buildAnalystContext({ asset, quant: q, liveSetup, fundamentals: fundamentals.data, news: news.data, regime: regime.result?.regime ?? null });
    void run({ mode: "asset", context }, (report) => setAssetReport({ key, report }));
  };
  const analyzeFinancials = () => {
    if (!text.trim()) return;
    void run({ mode: "financials", text, symbol: asset?.symbol }, setFinReport);
  };
  const dataLoading = quant.loading || fundamentals.loading || news.loading;
  const shownAsset = assetReport && assetReport.key === key ? assetReport.report : null;

  return (
    <Modal open={open} onClose={close} labelledBy="ai-analyst-title" className="max-w-3xl">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <Bot className="h-4 w-4 text-accent" />
        <div className="min-w-0">
          <h2 id="ai-analyst-title" className="text-sm font-semibold text-fg">
            AI Analyst {asset ? `· ${asset.symbol}` : ""}
          </h2>
          <p className="text-[11px] text-muted">Ringkasan riset dari data quant, aliran uang, fundamental, dan berita, atau baca laporan keuangan yang Anda tempel.</p>
        </div>
        <IconButton label="Tutup" onClick={close} className="ml-auto">
          <X className="h-4 w-4" />
        </IconButton>
      </div>
      <div className="flex gap-1 border-b border-line px-4 pt-2" role="tablist">
        {(
          [
            ["asset", "AI Report Emiten", Sparkles],
            ["financials", "Pembaca Laporan Keuangan", FileText],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-testid={`ai-tab-${id}`}
            onClick={() => setTab(id)}
            className={cn("-mb-px flex items-center gap-1.5 border-b-2 px-2 pb-2 text-xs font-medium", tab === id ? "border-accent text-accent" : "border-transparent text-muted hover:text-fg")}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>
      <div className="scrollbar-thin max-h-[72vh] space-y-3 overflow-y-auto p-4">
        {tab === "asset" ? (
          <>
            {!asset ? (
              <p className="text-xs text-muted">Pilih aset terlebih dahulu.</p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={analyzeAsset}
                  disabled={busy}
                  data-testid="ai-analyze-asset"
                  className="flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Analisis {asset.symbol}
                </button>
                <span className="text-[11px] text-subtle">{dataLoading ? "Mengumpulkan data quant, fundamental, dan berita…" : "Data siap dianalisis."}</span>
              </div>
            )}
            {error && <p className="text-xs text-down">{error}</p>}
            {shownAsset && <ReportView report={shownAsset} decimals={asset?.decimals ?? 2} />}
          </>
        ) : (
          <>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={9}
              spellCheck={false}
              maxLength={20_000}
              placeholder={"Tempel ringkasan angka laporan keuangan, mis.\nPendapatan 12.450 10.980\nLaba bersih 1.620 1.395\nTotal ekuitas 13.400\nTotal liabilitas 11.900"}
              data-testid="ai-fin-input"
              className="num w-full rounded-md border border-line bg-panel-2 p-2 text-xs text-fg outline-none focus:border-accent"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setText(SAMPLE_FINANCIAL_TEXT)}
                data-testid="ai-fin-sample"
                className="h-8 rounded-md border border-line px-3 text-xs text-fg hover:bg-hover"
              >
                Muat Contoh
              </button>
              <button
                type="button"
                onClick={analyzeFinancials}
                disabled={busy || !text.trim()}
                data-testid="ai-fin-analyze"
                className="flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />} Baca & Analisis
              </button>
              <span className="text-[11px] text-subtle">Angka contoh bersifat fiktif.</span>
            </div>
            {error && <p className="text-xs text-down">{error}</p>}
            {finReport && <ReportView report={finReport} decimals={asset?.decimals ?? 2} />}
          </>
        )}
      </div>
    </Modal>
  );
}
