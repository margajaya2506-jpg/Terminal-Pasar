"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BookPlus, History, LogOut, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { ChartInterval, MarketCode, OhlcBar } from "@/data/types";
import { replayTradesToJournal } from "@/lib/journal/replay";
import { closeSoundFor } from "@/lib/audio/soundFx";
import { triggerSound } from "@/store/useSoundStore";
import { useJournalStore } from "@/store/useJournalStore";
import type { ExitReason } from "@/lib/backtest/types";
import { cn } from "@/lib/cn";
import { formatNumber, trendClass } from "@/lib/format";
import {
  REPLAY_SPEEDS,
  buyAtBar,
  createReplayState,
  defaultReplayConfig,
  replaySummary,
  sellAtBar,
  stepBar,
  type ReplayConfig,
  type ReplaySpeed,
  type ReplayState,
} from "@/lib/replay/engine";
import type { AdaptiveSetup } from "@/lib/quant/adaptiveSetup";
import { setupToOrderPct } from "@/lib/quant/setupPolicy";
import type { TradeMarker } from "./ChartCanvas";

/** Minimal bar histori yang tampil sebelum titik mulai replay. */
export const MIN_REPLAY_HISTORY = 1;
const ALLOCATIONS = [25, 50, 100] as const;
const REASON_TONE: Record<ExitReason, "up" | "down" | "neutral" | "accent" | "warn"> = { TP: "up", SL: "down", SIGNAL: "accent", TIME: "warn", END: "neutral", MANUAL: "accent" };

interface ReplayPanelProps {
  /** Seluruh bar chart (replay hanya menampilkan `bars[0..index]`). */
  bars: OhlcBar[];
  /** Indeks bar terakhir yang tampil di chart. */
  index: number;
  onIndexChange: (index: number) => void;
  market: MarketCode;
  /** Simbol & interval untuk catatan Journal. */
  symbol: string;
  interval: ChartInterval;
  decimals: number;
  currency: string;
  onMarkers: (markers: TradeMarker[] | null) => void;
  onExit: () => void;
  /** Dipanggil saat replay diulang (Reset / ganti titik mulai), mis. untuk melepas kunci rencana replay. */
  onRestart?: () => void;
  /** Auto Setup aktif di chart replay; bila LONG, tombol "Isi SL/TP" menyalin SL% & TP1%. */
  autoSetup?: AdaptiveSetup | null;
}

const pct = (v: number, d = 2) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${formatNumber(Math.abs(v), d)}%`;
const dateOf = (t: number) => new Date(t * 1000).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

function Stat({ label, children, tone, testId }: { label: string; children: React.ReactNode; tone?: string; testId?: string }) {
  return (
    <div className="bg-panel px-3 py-1.5" data-testid={testId}>
      <div className="text-[10px] uppercase tracking-wider text-subtle">{label}</div>
      <div className={cn("num text-sm font-semibold text-fg", tone)}>{children}</div>
    </div>
  );
}

function PctInput({ label, value, onChange, testId }: { label: string; value: number | null; onChange: (v: number | null) => void; testId: string }) {
  return (
    <label className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-subtle">
      {label}
      <span className="flex h-7 w-16 items-center rounded-md border border-line bg-panel-2 pr-1 focus-within:border-accent">
        <input
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          placeholder="—"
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
        <span className="text-[10px]">%</span>
      </span>
    </label>
  );
}

/** Bar Replay + paper trading manual di bawah kanvas Supercharts. */
export function ReplayPanel({ bars, index, onIndexChange, market, symbol, interval, decimals, currency, onMarkers, onExit, onRestart, autoSetup }: ReplayPanelProps) {
  const addMany = useJournalStore((s) => s.addMany);
  const [journalMsg, setJournalMsg] = useState<string | null>(null);
  const [cfg, setCfg] = useState<ReplayConfig>(() => defaultReplayConfig(market));
  const [startIndex, setStartIndex] = useState(index);
  const [sim, setSim] = useState<ReplayState | null>(() => (bars[index] ? createReplayState(cfg, bars[index], index) : null));
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>("1x");
  const [alloc, setAlloc] = useState<(typeof ALLOCATIONS)[number]>(100);
  const [slPct, setSlPct] = useState<number | null>(null);
  const [tpPct, setTpPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"summary" | "trades">("summary");
  const barsRef = useRef(bars);
  barsRef.current = bars;
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;

  const lastIndex = bars.length - 1;
  const atEnd = sim !== null && sim.index >= lastIndex;

  // Indeks simulasi → chart.
  useEffect(() => {
    if (sim && sim.index !== index) onIndexChange(sim.index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim?.index]);

  // Marker BUY/SELL dari trade manual (+ BUY posisi yang masih terbuka).
  useEffect(() => {
    if (!sim) return onMarkers(null);
    const list: TradeMarker[] = sim.trades.flatMap((t) => [
      { time: t.entryTime, side: "BUY" as const, text: "BUY" },
      { time: t.exitTime, side: "SELL" as const, text: t.exitReason === "MANUAL" ? "SELL" : `SELL ${t.exitReason}` },
    ]);
    if (sim.position) list.push({ time: sim.position.entryTime, side: "BUY", text: "BUY" });
    onMarkers(list);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim?.trades, sim?.position]);
  useEffect(() => () => onMarkers(null), [onMarkers]);

  // Suara saat posisi tertutup (TP/SL otomatis saat candle maju, atau SELL manual): hanya saat jumlah trade bertambah.
  const tradeCount = sim?.trades.length ?? 0;
  const lastTrade = sim?.trades[tradeCount - 1] ?? null;
  const seenTrades = useRef(tradeCount);
  useEffect(() => {
    const prev = seenTrades.current;
    seenTrades.current = tradeCount;
    if (tradeCount > prev && lastTrade) triggerSound(closeSoundFor(lastTrade));
  }, [tradeCount, lastTrade]);

  const advance = () => {
    setSim((s) => {
      const all = barsRef.current;
      if (!s || s.index >= all.length - 1) return s;
      return stepBar(s, all[s.index + 1], cfgRef.current);
    });
  };

  // Play: maju satu candle per tick sesuai kecepatan; berhenti otomatis di bar terakhir.
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(advance, REPLAY_SPEEDS[speed]);
    return () => clearInterval(id);
  }, [playing, speed]);
  useEffect(() => {
    if (playing && atEnd) setPlaying(false);
  }, [playing, atEnd]);

  const restart = (start: number, c = cfg) => {
    const i = Math.min(Math.max(MIN_REPLAY_HISTORY, start), Math.max(0, lastIndex - 1));
    setStartIndex(i);
    setSim(bars[i] ? createReplayState(c, bars[i], i) : null);
    setStarted(false);
    setPlaying(false);
    setError(null);
    onRestart?.();
  };
  const setupPct = setupToOrderPct(autoSetup);

  const summary = useMemo(() => (sim ? replaySummary(sim) : null), [sim]);
  const money = (v: number) => `${v < 0 ? "−" : ""}${formatNumber(Math.abs(v), market === "IDX" ? 0 : 2)}`;
  const qtyFmt = (q: number) => formatNumber(q, market === "CRYPTO" ? 4 : 0);

  if (bars.length < 3 || !sim || !summary) {
    return (
      <section data-testid="replay-panel" aria-label="Bar Replay" className="flex shrink-0 items-center gap-2 border-t border-line bg-panel px-3 py-2 text-xs text-muted">
        Bar Replay butuh minimal 3 bar di chart.
        <button type="button" onClick={onExit} className="ml-auto rounded-md border border-line px-2 py-1 text-fg hover:bg-hover">
          Exit Replay
        </button>
      </section>
    );
  }

  const buy = () => {
    const r = buyAtBar(sim, bars[sim.index], cfg, { pct: alloc }, slPct, tpPct);
    setError(r.error);
    if (!r.error) {
      setSim(r.state);
      setStarted(true);
      triggerSound("entry");
    }
  };
  const sell = () => {
    setSim(sellAtBar(sim, bars[sim.index], cfg, "MANUAL"));
    setError(null);
  };
  const next = () => {
    setStarted(true);
    advance();
  };
  const togglePlay = () => {
    if (atEnd) return;
    setStarted(true);
    setPlaying((p) => !p);
  };

  const pos = sim.position;
  const shown = bars[sim.index];
  const saveToJournal = () => {
    const added = addMany(replayTradesToJournal(sim.trades, { symbol, market, interval }));
    setJournalMsg(added > 0 ? `${added} trade disimpan ke Journal.` : "Semua trade replay ini sudah ada di Journal.");
  };

  return (
    <section data-testid="replay-panel" aria-label="Bar Replay" className="@container flex max-h-[46vh] min-h-[180px] shrink-0 flex-col border-t border-line bg-panel">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-1.5">
        <History className="h-3.5 w-3.5 text-warn" />
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-fg">Bar Replay · Paper Trading</h3>
        <span className="num truncate text-[10px] text-subtle" data-testid="replay-position">
          Bar {sim.index + 1} / {bars.length} · {dateOf(shown.time)} · C {formatNumber(shown.close, decimals)}
        </span>
        <button type="button" onClick={onExit} data-testid="replay-exit" className="ml-auto flex h-6 items-center gap-1 rounded-md border border-line px-2 text-[11px] text-muted hover:bg-hover hover:text-fg">
          <LogOut className="h-3 w-3" /> Exit Replay
        </button>
      </header>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <div className="flex items-center gap-1" role="group" aria-label="Kontrol pemutar">
            <button type="button" onClick={() => restart(startIndex)} title="Reset ke titik mulai" data-testid="replay-reset" className="flex h-7 items-center gap-1 rounded-md border border-line px-2 text-xs text-fg hover:bg-hover">
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
            <button type="button" onClick={togglePlay} disabled={atEnd} data-testid="replay-play" aria-pressed={playing} className="flex h-7 items-center gap-1 rounded-md bg-accent px-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50">
              {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />} {playing ? "Pause" : "Play"}
            </button>
            <button type="button" onClick={next} disabled={atEnd || playing} data-testid="replay-next" className="flex h-7 items-center gap-1 rounded-md border border-line px-2 text-xs text-fg hover:bg-hover disabled:opacity-50">
              <SkipForward className="h-3 w-3" /> Next +1
            </button>
            <div className="ml-1 flex items-center rounded-md border border-line p-0.5" role="group" aria-label="Kecepatan">
              {(Object.keys(REPLAY_SPEEDS) as ReplaySpeed[]).map((sp) => (
                <button key={sp} type="button" aria-pressed={speed === sp} onClick={() => setSpeed(sp)} className={cn("num h-6 rounded-sm px-1.5 text-[11px]", speed === sp ? "bg-accent-soft text-accent" : "text-muted hover:text-fg")}>
                  {sp}
                </button>
              ))}
            </div>
          </div>

          {!started ? (
            <label className="flex min-w-[180px] flex-1 items-center gap-2 text-[10px] uppercase tracking-wider text-subtle">
              Titik mulai
              <input
                type="range"
                min={MIN_REPLAY_HISTORY}
                max={Math.max(MIN_REPLAY_HISTORY, lastIndex - 1)}
                value={startIndex}
                data-testid="replay-start-slider"
                aria-label="Titik mulai replay"
                onChange={(e) => restart(Number(e.target.value))}
                className="flex-1"
              />
            </label>
          ) : (
            atEnd && <span className="text-[11px] text-subtle">Replay sampai di bar terakhir.</span>
          )}

          <div className="ml-auto flex flex-wrap items-center gap-1.5" role="group" aria-label="Order virtual">
            {!started && (
              <label className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-subtle">
                Modal
                <input
                  type="number"
                  min={0}
                  value={cfg.initialCapital}
                  data-testid="replay-capital"
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (Number.isFinite(n) && n > 0) {
                      const c = { ...cfg, initialCapital: n };
                      setCfg(c);
                      restart(startIndex, c);
                    }
                  }}
                  className="num h-7 w-28 rounded-md border border-line bg-panel-2 px-1.5 text-xs text-fg outline-none focus:border-accent"
                />
              </label>
            )}
            <div className="flex items-center rounded-md border border-line p-0.5" role="group" aria-label="Alokasi saldo">
              {ALLOCATIONS.map((a) => (
                <button key={a} type="button" aria-pressed={alloc === a} onClick={() => setAlloc(a)} className={cn("num h-6 rounded-sm px-1.5 text-[11px]", alloc === a ? "bg-accent-soft text-accent" : "text-muted hover:text-fg")}>
                  {a}%
                </button>
              ))}
            </div>
            <PctInput label="SL" value={slPct} onChange={setSlPct} testId="replay-sl" />
            <PctInput label="TP" value={tpPct} onChange={setTpPct} testId="replay-tp" />
            {setupPct && (
              <button
                type="button"
                onClick={() => {
                  setSlPct(setupPct.slPct);
                  setTpPct(setupPct.tpPct);
                }}
                title={`Salin dari Auto Setup LONG: SL ${formatNumber(setupPct.slPct, 2)}% dan TP1 ${formatNumber(setupPct.tpPct, 2)}% dari harga entry`}
                data-testid="replay-fill-setup"
                className="h-7 rounded-md border border-line px-2 text-[11px] text-fg hover:bg-hover"
              >
                Isi SL/TP
              </button>
            )}
            {pos ? (
              <button type="button" onClick={sell} data-testid="replay-sell" className="h-7 rounded-md bg-down px-4 text-xs font-bold text-white hover:opacity-90">
                SELL
              </button>
            ) : (
              <button type="button" onClick={buy} data-testid="replay-buy" className="h-7 rounded-md bg-up px-4 text-xs font-bold text-white hover:opacity-90">
                BUY
              </button>
            )}
          </div>
        </div>
        {error && (
          <p role="alert" className="px-3 pt-1 text-xs text-down">
            {error}
          </p>
        )}
        {pos && (
          <p className="num px-3 pt-1 text-[11px] text-muted" data-testid="replay-open-position">
            Posisi: {qtyFmt(pos.qty)} @ {formatNumber(pos.avgPrice, decimals)}
            {pos.sl !== null && ` · SL ${formatNumber(pos.sl, decimals)}`}
            {pos.tp !== null && ` · TP ${formatNumber(pos.tp, decimals)}`}
          </p>
        )}

        <div className="mt-1 grid grid-cols-2 gap-px border-y border-line bg-line @3xl:grid-cols-5" data-testid="replay-summary">
          <Stat label="Ekuitas" testId="replay-equity">
            {money(summary.equity)} <span className={cn("text-[11px]", trendClass(summary.netProfitPct))}>({pct(summary.netProfitPct)})</span>
          </Stat>
          <Stat label="Unrealized PnL" tone={trendClass(summary.unrealizedPnl)} testId="replay-unrealized">
            {money(summary.unrealizedPnl)}
          </Stat>
          <Stat label="Realized PnL" tone={trendClass(summary.realizedPnl)} testId="replay-realized">
            {money(summary.realizedPnl)}
          </Stat>
          <Stat label="Win / Loss" testId="replay-wl">
            <span className="text-up">{summary.wins}W</span> / <span className="text-down">{summary.losses}L</span>
          </Stat>
          <Stat label="Win Rate" testId="replay-winrate">
            {formatNumber(summary.winRatePct, 1)}%
          </Stat>
        </div>

        <div className="flex items-center gap-1 px-3 py-1.5" role="tablist" aria-label="Riwayat replay">
          {(
            [
              ["summary", "Ringkasan"],
              ["trades", `Riwayat Trade (${sim.trades.length})`],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn("h-6 rounded-sm px-2 text-[11px] font-medium", tab === id ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg")}>
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={saveToJournal}
            disabled={sim.trades.length === 0}
            data-testid="replay-save-journal"
            className="ml-2 flex h-6 items-center gap-1 rounded-sm border border-line px-2 text-[11px] text-fg hover:bg-hover disabled:opacity-50"
          >
            <BookPlus className="h-3 w-3" /> Simpan ke Journal
          </button>
          {journalMsg && (
            <span className="text-[10px] text-up" data-testid="replay-journal-msg">
              {journalMsg}
            </span>
          )}
          <span className="ml-auto text-[10px] text-subtle">
            Kas {money(summary.cash)} {currency} · fee {formatNumber(cfg.buyFeePct, 2)}% / {formatNumber(cfg.sellFeePct, 2)}% · lot {market === "IDX" ? "100" : market === "CRYPTO" ? "0,0001" : "1"}
          </span>
        </div>
        {tab === "summary" ? (
          <p className="px-3 pb-2 text-[11px] text-muted">
            BUY/SELL dieksekusi di close bar yang sedang tampil. SL/TP dicek di setiap candle berikutnya; bila keduanya tersentuh di candle yang sama dihitung SL. Bar setelah titik replay disembunyikan.
          </p>
        ) : (
          <div className="overflow-x-auto px-1 pb-2">
            <table className="w-full min-w-[640px] text-xs" data-testid="replay-trades">
              <thead>
                <tr className="border-b border-line text-[10px] uppercase tracking-wider text-subtle">
                  {["#", "Entry", "Exit", "Qty", "Buy", "Sell", "Net PnL", "Return %", "Reason"].map((h) => (
                    <th key={h} className={cn("px-2 py-1 font-medium", h === "#" || h === "Entry" || h === "Exit" || h === "Reason" ? "text-left" : "text-right")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sim.trades.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-2 py-4 text-center text-muted">
                      Belum ada trade tertutup.
                    </td>
                  </tr>
                )}
                {sim.trades.map((t) => (
                  <tr key={t.id} className="border-b border-line/60 last:border-0" data-replay-trade={t.id}>
                    <td className="num px-2 py-1 text-muted">{t.id}</td>
                    <td className="num px-2 py-1 text-muted">{dateOf(t.entryTime)}</td>
                    <td className="num px-2 py-1 text-muted">{dateOf(t.exitTime)}</td>
                    <td className="num px-2 py-1 text-right text-fg">{qtyFmt(t.qty)}</td>
                    <td className="num px-2 py-1 text-right text-fg">{formatNumber(t.entryPrice, decimals)}</td>
                    <td className="num px-2 py-1 text-right text-fg">{formatNumber(t.exitPrice, decimals)}</td>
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
    </section>
  );
}
