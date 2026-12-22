"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, FlaskConical, Play, Rows3, X } from "lucide-react";
import { LightweightChart } from "@/components/charts/LightweightChart";
import { Badge } from "@/components/ui/Badge";
import type { MarketCode, OhlcBar } from "@/data/types";
import { compareAllStrategies, defaultConfig, runBacktest, type StrategyComparisonRow } from "@/lib/backtest/engine";
import { STRATEGY_LIST } from "@/lib/backtest/strategies";
import type { BacktestConfig, BacktestResult, ExitReason, StrategyId } from "@/lib/backtest/types";
import { cn } from "@/lib/cn";
import { formatNumber, trendClass } from "@/lib/format";

/** Minimal bar agar hasil backtest bermakna. */
export const MIN_BACKTEST_BARS = 60;

const REASON_TONE: Record<ExitReason, "up" | "down" | "neutral" | "accent" | "warn"> = { TP: "up", SL: "down", SIGNAL: "accent", TIME: "warn", END: "neutral", MANUAL: "accent" };

interface BacktestPanelProps {
  bars: OhlcBar[];
  market: MarketCode;
  decimals: number;
  currency: string;
  /** Berubah saat simbol/interval/range berganti (hasil lama tidak lagi berlaku). */
  dataKey: string;
  result: BacktestResult | null;
  onResult: (r: BacktestResult | null) => void;
  markersOn: boolean;
  onToggleMarkers: () => void;
  onClose: () => void;
}

function NumField({ label, value, onChange, step = "any", min = 0, placeholder, suffix, testId }: { label: string; value: number | null; onChange: (v: number | null) => void; step?: string; min?: number; placeholder?: string; suffix?: string; testId?: string }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[10px] uppercase tracking-wider text-subtle">{label}</span>
      <span className="flex h-7 items-center rounded-md border border-line bg-panel-2 pr-1.5 focus-within:border-accent">
        <input
          type="number"
          inputMode="decimal"
          step={step}
          min={min}
          value={value ?? ""}
          placeholder={placeholder}
          data-testid={testId}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === "") return onChange(null);
            const n = Number(raw);
            if (Number.isFinite(n) && n >= min) onChange(n);
          }}
          className="num h-full w-full min-w-0 bg-transparent px-2 text-xs text-fg outline-none"
        />
        {suffix && <span className="text-[10px] text-subtle">{suffix}</span>}
      </span>
    </label>
  );
}

function Kpi({ label, children, tone }: { label: string; children: React.ReactNode; tone?: string }) {
  return (
    <div className="bg-panel px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-subtle">{label}</div>
      <div className={cn("num mt-0.5 text-sm font-semibold text-fg", tone)}>{children}</div>
    </div>
  );
}

const pct = (v: number, d = 2) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatNumber(Math.abs(v), d)}%`;
const dateOf = (t: number) => new Date(t * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit", timeZone: "UTC" });

/** Drawer Strategy Backtester di bawah kanvas Supercharts. */
export function BacktestPanel({ bars, market, decimals, currency, dataKey, result, onResult, markersOn, onToggleMarkers, onClose }: BacktestPanelProps) {
  const [cfg, setCfg] = useState<BacktestConfig>(() => defaultConfig(market));
  const [collapsed, setCollapsed] = useState(false);
  const [tab, setTab] = useState<"equity" | "trades" | "compare">("equity");
  const [error, setError] = useState<string | null>(null);
  const [comparison, setComparison] = useState<StrategyComparisonRow[] | null>(null);

  // Ganti pasar → default modal/fee/lot pasar tersebut (strategi dipertahankan).
  useEffect(() => {
    setCfg((c) => ({ ...defaultConfig(market, c.strategyId) }));
  }, [market]);
  // Simbol/interval/range berganti → hasil lama dibuang.
  useEffect(() => {
    onResult(null);
    setError(null);
    setComparison(null);
    setTab((t) => (t === "compare" ? "equity" : t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey]);

  const set = <K extends keyof BacktestConfig>(k: K, v: BacktestConfig[K]) => setCfg((c) => ({ ...c, [k]: v }));
  const validate = () => {
    if (bars.length < MIN_BACKTEST_BARS) {
      setError(`Butuh minimal ${MIN_BACKTEST_BARS} bar; chart ini baru ${bars.length}. Perpanjang range atau ganti interval.`);
      onResult(null);
      return false;
    }
    if (!(cfg.initialCapital > 0)) {
      setError("Modal awal harus lebih dari 0.");
      return false;
    }
    setError(null);
    return true;
  };
  const run = () => {
    if (!validate()) return;
    onResult(runBacktest(bars, cfg));
    if (tab === "compare") setTab("equity");
  };
  // Keempat strategi dengan modal, risk, fee, dan SL/TP yang sama; hasil teratas langsung tampil di chart.
  const compareAll = () => {
    if (!validate()) return;
    const rows = compareAllStrategies(bars, cfg);
    setComparison(rows);
    setCfg((c) => ({ ...c, strategyId: rows[0].strategyId }));
    onResult(rows[0].result);
    setTab("compare");
  };
  const pickRow = (row: StrategyComparisonRow) => {
    setCfg((c) => ({ ...c, strategyId: row.strategyId }));
    onResult(row.result);
  };

  const equityBars = useMemo<OhlcBar[]>(
    () => (result ? result.equityCurve.map((p) => ({ time: p.time, open: p.equity, high: p.equity, low: p.equity, close: p.equity, volume: 0 })) : []),
    [result],
  );
  const s = result?.stats;
  const money = (v: number) => `${v < 0 ? "−" : ""}${formatNumber(Math.abs(v), market === "IDX" ? 0 : 2)}`;
  const qtyFmt = (q: number) => formatNumber(q, market === "CRYPTO" ? 4 : 0);

  return (
    <section data-testid="backtest-panel" aria-label="Strategy Backtester" className={cn("@container flex shrink-0 flex-col border-t border-line bg-panel", collapsed ? "" : "max-h-[46vh] min-h-[220px]")}>
      <header className="flex items-center gap-2 border-b border-line px-3 py-1.5">
        <FlaskConical className="h-3.5 w-3.5 text-accent" />
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-fg">Strategy Backtester</h3>
        <span className="truncate text-[10px] text-subtle">{bars.length} bar di chart · sinyal di close, eksekusi di open bar berikutnya</span>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? "Buka panel backtest" : "Ciutkan panel backtest"} className="flex h-6 w-6 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-fg">
            {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          <button type="button" onClick={onClose} aria-label="Tutup panel backtest" className="flex h-6 w-6 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-fg">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {!collapsed && (
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          <div className="flex flex-wrap items-end gap-2 border-b border-line px-3 py-2" data-testid="backtest-config">
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] uppercase tracking-wider text-subtle">Strategi</span>
              <select
                value={cfg.strategyId}
                onChange={(e) => set("strategyId", e.target.value as StrategyId)}
                aria-label="Pilih strategi"
                title={STRATEGY_LIST.find((x) => x.id === cfg.strategyId)?.description}
                className="h-7 rounded-md border border-line bg-panel-2 px-1.5 text-xs text-fg outline-none focus:border-accent"
              >
                {STRATEGY_LIST.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="w-32">
              <NumField label={`Modal awal (${currency || "—"})`} value={cfg.initialCapital} onChange={(v) => set("initialCapital", v ?? 0)} testId="bt-capital" />
            </div>
            <label className="flex flex-col gap-0.5">
              <span className="text-[10px] uppercase tracking-wider text-subtle">Ukuran posisi</span>
              <select value={cfg.sizing} onChange={(e) => set("sizing", e.target.value as BacktestConfig["sizing"])} aria-label="Mode ukuran posisi" className="h-7 rounded-md border border-line bg-panel-2 px-1.5 text-xs text-fg outline-none focus:border-accent">
                <option value="risk">Risk % per trade</option>
                <option value="equity">Alokasi % ekuitas</option>
              </select>
            </label>
            <div className="w-20">
              {cfg.sizing === "risk" ? (
                <NumField label="Risk" value={cfg.riskPerTradePct} onChange={(v) => set("riskPerTradePct", v ?? 0)} suffix="%" testId="bt-risk" />
              ) : (
                <NumField label="Alokasi" value={cfg.allocationPct} onChange={(v) => set("allocationPct", Math.min(v ?? 0, 100))} suffix="%" />
              )}
            </div>
            <div className="w-20">
              <NumField label="Fee beli" value={cfg.buyFeePct} onChange={(v) => set("buyFeePct", v ?? 0)} suffix="%" testId="bt-buyfee" />
            </div>
            <div className="w-20">
              <NumField label="Fee jual" value={cfg.sellFeePct} onChange={(v) => set("sellFeePct", v ?? 0)} suffix="%" testId="bt-sellfee" />
            </div>
            <div className="w-20">
              <NumField label="SL (opsional)" value={cfg.stopLossPct} onChange={(v) => set("stopLossPct", v)} placeholder="auto" suffix="%" testId="bt-sl" />
            </div>
            <div className="w-20">
              <NumField label="TP (opsional)" value={cfg.takeProfitPct} onChange={(v) => set("takeProfitPct", v)} placeholder="auto" suffix="%" testId="bt-tp" />
            </div>
            <button type="button" onClick={run} className="flex h-7 items-center gap-1 rounded-md bg-accent px-3 text-xs font-semibold text-white hover:opacity-90">
              <Play className="h-3 w-3" /> Run Backtest
            </button>
            <button type="button" onClick={compareAll} className="flex h-7 items-center gap-1 rounded-md border border-accent px-2.5 text-xs font-semibold text-accent hover:bg-accent-soft">
              <Rows3 className="h-3 w-3" /> Bandingkan Semua
            </button>
            <button
              type="button"
              onClick={onToggleMarkers}
              aria-pressed={markersOn}
              disabled={!result}
              className={cn("h-7 rounded-md border px-2 text-xs font-medium disabled:opacity-50", markersOn ? "border-accent bg-accent-soft text-accent" : "border-line text-muted hover:text-fg")}
            >
              Toggle Markers on Chart
            </button>
          </div>
          <p className="px-3 pt-1 text-[10px] text-subtle">
            Lot {market === "IDX" ? "100 lembar" : market === "CRYPTO" ? "0,0001" : "1"} · mode Risk memasang stop proteksi 2×ATR bila SL kosong · SL & TP di candle yang sama dihitung SL. Hasil historis, bukan jaminan.
          </p>
          {error && (
            <p role="alert" className="px-3 pt-1 text-xs text-down">
              {error}
            </p>
          )}

          {result && s && (
            <div data-testid="backtest-result">
              <div className="mt-2 grid grid-cols-2 gap-px border-y border-line bg-line @3xl:grid-cols-6" data-testid="backtest-kpis">
                <Kpi label="Win / Loss">
                  <span className="text-up">{s.wins}W</span> / <span className="text-down">{s.losses}L</span>
                </Kpi>
                <Kpi label="Win Rate">{formatNumber(s.winRatePct, 1)}%</Kpi>
                <Kpi label="Profit Factor">{s.profitFactor === null ? (s.wins > 0 ? "∞" : "—") : formatNumber(s.profitFactor, 2)}</Kpi>
                <Kpi label="Net Profit" tone={trendClass(s.netProfit)}>
                  {money(s.netProfit)} <span className="text-[11px]">({pct(s.netProfitPct)})</span>
                </Kpi>
                <Kpi label="Max Drawdown" tone="text-down">
                  {pct(s.maxDrawdownPct)}
                </Kpi>
                <Kpi label="Expectancy" tone={trendClass(s.expectancyPct)}>
                  {pct(s.expectancyPct)}
                </Kpi>
              </div>

              <div className="flex items-center gap-1 px-3 py-1.5" role="tablist" aria-label="Hasil backtest">
                {(
                  [
                    ["equity", "Equity Curve"],
                    ["trades", `Trade Log (${s.totalTrades})`],
                    ...(comparison ? ([["compare", "Perbandingan"]] as const) : []),
                  ] as const
                ).map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn("h-6 rounded-sm px-2 text-[11px] font-medium", tab === id ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg")}>
                    {label}
                  </button>
                ))}
                <span className="ml-auto text-[10px] text-subtle">
                  Fee total {money(s.totalFees)} · ekuitas akhir {money(s.finalEquity)} {currency}
                </span>
              </div>

              {tab === "compare" && comparison ? (
                <div className="overflow-x-auto px-1 pb-2">
                  <table className="w-full min-w-[640px] text-xs" data-testid="strategy-comparison">
                    <thead>
                      <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
                        {["Strategi", "Trade", "W/L", "Win Rate", "Profit Factor", "Net Profit %", "Max DD %"].map((h) => (
                          <th key={h} className={cn("px-2 py-1 font-medium", h === "Strategi" ? "text-left" : "text-right")}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {comparison.map((row, i) => {
                        const st = row.result.stats;
                        const selected = result === row.result;
                        return (
                          <tr
                            key={row.strategyId}
                            data-strategy={row.strategyId}
                            aria-selected={selected}
                            tabIndex={0}
                            onClick={() => pickRow(row)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                pickRow(row);
                              }
                            }}
                            className={cn("cursor-pointer border-b border-line/60 last:border-0 hover:bg-hover", selected && "bg-accent-soft")}
                          >
                            <td className="px-2 py-1 text-fg">
                              {i === 0 && <span className="mr-1 text-accent">★</span>}
                              {row.name}
                            </td>
                            <td className="num px-2 py-1 text-right text-fg">{st.totalTrades}</td>
                            <td className="num px-2 py-1 text-right">
                              <span className="text-up">{st.wins}</span>/<span className="text-down">{st.losses}</span>
                            </td>
                            <td className="num px-2 py-1 text-right text-fg">{formatNumber(st.winRatePct, 1)}%</td>
                            <td className="num px-2 py-1 text-right text-fg">{st.profitFactor === null ? (st.wins > 0 ? "∞" : "—") : formatNumber(st.profitFactor, 2)}</td>
                            <td className={cn("num px-2 py-1 text-right font-semibold", trendClass(st.netProfitPct))}>{pct(st.netProfitPct)}</td>
                            <td className="num px-2 py-1 text-right text-down">{pct(st.maxDrawdownPct)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <p className="px-2 pt-1 text-[10px] text-subtle">Modal, sizing, fee, dan SL/TP sama untuk semua strategi · urut Net Profit % · klik baris untuk menampilkan marker strategi itu.</p>
                </div>
              ) : tab === "equity" ? (
                <div className="px-2 pb-2" data-testid="equity-curve">
                  <LightweightChart bars={equityBars} type="area" height={180} showVolume={false} decimals={market === "IDX" ? 0 : 2} />
                </div>
              ) : (
                <div className="overflow-x-auto px-1 pb-2">
                  <table className="w-full min-w-[760px] text-xs" data-testid="trade-log">
                    <thead>
                      <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
                        {["#", "Entry", "Exit", "Qty", "Buy", "Sell", "Fees", "Net PnL", "Return %", "Reason"].map((h) => (
                          <th key={h} className={cn("px-2 py-1 font-medium", h === "#" || h === "Entry" || h === "Exit" || h === "Reason" ? "text-left" : "text-right")}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {result.trades.length === 0 && (
                        <tr>
                          <td colSpan={10} className="px-2 py-6 text-center text-muted">
                            Tidak ada trade: sinyal strategi tidak muncul di data ini.
                          </td>
                        </tr>
                      )}
                      {result.trades.map((t) => (
                        <tr key={t.id} className="border-b border-line/60 last:border-0 hover:bg-hover" data-trade={t.id}>
                          <td className="num px-2 py-1 text-muted">{t.id}</td>
                          <td className="num px-2 py-1 text-muted">{dateOf(t.entryTime)}</td>
                          <td className="num px-2 py-1 text-muted">{dateOf(t.exitTime)}</td>
                          <td className="num px-2 py-1 text-right text-fg">{qtyFmt(t.qty)}</td>
                          <td className="num px-2 py-1 text-right text-fg">{formatNumber(t.entryPrice, decimals)}</td>
                          <td className="num px-2 py-1 text-right text-fg">{formatNumber(t.exitPrice, decimals)}</td>
                          <td className="num px-2 py-1 text-right text-muted">{money(t.fees)}</td>
                          <td className={cn("num px-2 py-1 text-right font-semibold", trendClass(t.netPnl))}>{money(t.netPnl)}</td>
                          <td className={cn("num px-2 py-1 text-right", trendClass(t.returnPct))}>{pct(t.returnPct)}</td>
                          <td className="px-2 py-1">
                            <Badge tone={REASON_TONE[t.exitReason]}>{t.exitReason}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
