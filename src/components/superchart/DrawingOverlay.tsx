"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { Logical } from "lightweight-charts";
import type { OhlcBar } from "@/data/types";
import { barIndexAt, fibLevels, measure, snapToOhlc, timeAtIndex } from "@/lib/drawing/geometry";
import {
  DRAWING_COLORS,
  DRAWING_DASHES,
  DRAWING_WIDTHS,
  beginDrag,
  dashArray,
  dragTo,
  endDrag,
  mergeStyle,
  resolveStyle,
  type DragSession,
  type DragTarget,
} from "@/lib/drawing/edit";
import { TOOL_POINTS, type DataPoint, type Drawing, type DrawingStyle, type ShapeType } from "@/lib/drawing/types";
import { cn } from "@/lib/cn";
import { formatNumber, formatPct } from "@/lib/format";
import { newDrawingId, useDrawingStore } from "@/store/useDrawingStore";
import { useTerminalStore } from "@/store/useTerminalStore";
import { CHART_THEMES } from "@/components/charts/LightweightChart";
import type { ChartEngine } from "./ChartCanvas";
import { useSyncRemeasure } from "./remeasure";

interface DrawingOverlayProps {
  engine: ChartEngine | null;
  bars: OhlcBar[];
  assetKey: string;
  decimals: number;
  /** Berubah saat Reset / Log / Auto / jumlah bar berubah → paksa ukur ulang koordinat. */
  syncKey?: string;
}

const EMPTY: Drawing[] = [];
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);

/**
 * Lapisan SVG di atas pane harga. Gambar disimpan dalam koordinat data (time, price) dan
 * dikonversi ke piksel lewat time scale (indeks logis) & price series, sehingga ikut pan/zoom.
 */
export function DrawingOverlay({ engine, bars, assetKey, decimals, syncKey }: DrawingOverlayProps) {
  const drawings = useDrawingStore((s) => s.docs[assetKey]?.drawings ?? EMPTY);
  const tool = useDrawingStore((s) => s.tool);
  const magnet = useDrawingStore((s) => s.magnet);
  const hidden = useDrawingStore((s) => s.hidden);
  const locked = useDrawingStore((s) => s.locked);
  const selectedId = useDrawingStore((s) => s.selectedId);
  const theme = useTerminalStore((s) => s.theme);
  const palette = CHART_THEMES[theme];

  const [, setTick] = useState(0);
  const [pending, setPending] = useState<DataPoint[]>([]);
  const [hover, setHover] = useState<DataPoint | null>(null);
  /** Input teks inline: catatan baru, atau edit ulang bila `editId` terisi. */
  const [textDraft, setTextDraft] = useState<{ point: DataPoint; value: string; editId?: string } | null>(null);
  /** Drag titik kontrol / badan yang sedang berlangsung (state lokal; commit sekali saat mouseup). */
  const [drag, setDrag] = useState<DragSession | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  /** Draft aktif; dikosongkan segera saat commit/batal supaya blur susulan tidak menyimpan dua kali. */
  const draftRef = useRef(textDraft);
  draftRef.current = textDraft;
  // Ukuran awal langsung dari pane bila engine sudah siap; effect di bawah menjaga tetap sinkron.
  const [size, setSize] = useState(() => (engine ? engine.chart.paneSize(0) : { width: 0, height: 0 }));
  const svgRef = useRef<SVGSVGElement>(null);
  const barsRef = useRef(bars);
  barsRef.current = bars;

  /* ---------------- konversi koordinat ---------------- */

  const toX = useCallback(
    (time: number) => {
      if (!engine || bars.length === 0) return null;
      const c = engine.chart.timeScale().logicalToCoordinate(barIndexAt(bars, time) as Logical);
      return c === null ? null : (c as number);
    },
    [engine, bars],
  );
  const toY = useCallback(
    (price: number) => {
      if (!engine) return null;
      const c = engine.price.priceToCoordinate(price);
      return c === null ? null : (c as number);
    },
    [engine],
  );
  /** Piksel → titik data. `snap=false` mengabaikan Weak Magnet (dipakai saat menggeser badan shape). */
  const fromPixel = useCallback(
    (x: number, y: number, snap = true): DataPoint | null => {
      if (!engine || bars.length === 0) return null;
      const logical = engine.chart.timeScale().coordinateToLogical(x);
      const price = engine.price.coordinateToPrice(y);
      if (logical === null || price === null) return null;
      const p = { time: timeAtIndex(bars, Math.round(logical as number)), price: price as number };
      return magnet && snap ? snapToOhlc(bars, p) : p;
    },
    [engine, bars, magnet],
  );

  /* ---------------- sinkron dengan pan/zoom/skala ---------------- */

  const drawingActive = tool !== "cursor" && !locked;
  /** Loop rAF hanya perlu jalan bila ada yang digambar / sedang menggambar. */
  const needsSync = drawings.length > 0 || drawingActive || textDraft !== null;
  const editable = !drawingActive && !locked && !hidden;

  // Ukuran pane: sekali saat mount + setiap container chart berubah ukuran.
  useEffect(() => {
    if (!engine) return;
    const measure = () => {
      const pane = engine.chart.paneSize(0);
      setSize((s) => (s.width === pane.width && s.height === pane.height ? s : { width: pane.width, height: pane.height }));
    };
    measure();
    const el = engine.chart.chartElement?.();
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => requestAnimationFrame(measure));
    ro.observe(el);
    return () => ro.disconnect();
  }, [engine]);

  // Sinkron dengan pan/zoom/skala — hanya saat dibutuhkan.
  useEffect(() => {
    if (!engine || !needsSync) return;
    let raf = 0;
    let sig = "";
    const loop = () => {
      const pane = engine.chart.paneSize(0);
      const range = engine.chart.timeScale().getVisibleLogicalRange();
      const ref = barsRef.current.at(-1)?.close ?? 1;
      const next = [pane.width, pane.height, range?.from, range?.to, engine.price.priceToCoordinate(ref), engine.price.priceToCoordinate(ref * 1.1)].join("|");
      if (next !== sig) {
        sig = next;
        setSize((s) => (s.width === pane.width && s.height === pane.height ? s : { width: pane.width, height: pane.height }));
        setTick((t) => t + 1);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [engine, needsSync]);

  // Reset / Log / Auto: paksa ukur ulang dalam 2 frame + timer cadangan.
  useSyncRemeasure(syncKey, !!engine, () => {
    if (!engine) return;
    const pane = engine.chart.paneSize(0);
    setSize((s) => (s.width === pane.width && s.height === pane.height ? s : { width: pane.width, height: pane.height }));
    setTick((t) => t + 1);
  });

  // Klik area kosong chart (mode cursor) → lepas pilihan.
  useEffect(() => {
    if (!engine) return;
    const onClick = () => useDrawingStore.getState().select(null);
    engine.chart.subscribeClick(onClick);
    return () => engine.chart.unsubscribeClick(onClick);
  }, [engine]);

  // Ganti tool / simbol → batalkan gambar setengah jadi.
  useEffect(() => {
    setPending([]);
    setTextDraft(null);
  }, [tool, assetKey]);

  /* ---------------- keyboard ---------------- */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const st = useDrawingStore.getState();
      if (e.key === "Escape") {
        setPending([]);
        setTextDraft(null);
        st.setTool("cursor");
        st.select(null);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && st.selectedId) {
        e.preventDefault();
        st.remove(assetKey, st.selectedId);
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        st.undo(assetKey);
      } else if (mod && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
        e.preventDefault();
        st.redo(assetKey);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [assetKey]);

  /* ---------------- interaksi menggambar ---------------- */

  const pointAt = useCallback(
    (clientX: number, clientY: number, snap = true) => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      return fromPixel(clientX - rect.left, clientY - rect.top, snap);
    },
    [fromPixel],
  );
  const localPoint = (e: React.MouseEvent) => pointAt(e.clientX, e.clientY);

  const onClick = (e: React.MouseEvent) => {
    if (!drawingActive || textDraft) return;
    const p = localPoint(e);
    if (!p) return;
    const shape = tool as ShapeType;
    if (shape === "text") {
      setTextDraft({ point: p, value: "" });
      return;
    }
    const pts = [...pending, p];
    if (pts.length >= TOOL_POINTS[shape]) {
      useDrawingStore.getState().add(assetKey, { id: newDrawingId(), type: shape, points: pts, createdAt: Date.now() });
      setPending([]);
    } else {
      setPending(pts);
    }
  };

  const commitText = () => {
    const draft = draftRef.current;
    draftRef.current = null;
    setTextDraft(null);
    if (!draft) return;
    const value = draft.value.trim().slice(0, 80);
    const st = useDrawingStore.getState();
    if (draft.editId) {
      const current = st.docs[assetKey]?.drawings.find((d) => d.id === draft.editId);
      // Teks kosong saat edit = batal (teks lama dipertahankan).
      if (current && value && value !== current.text) st.update(assetKey, draft.editId, { text: value });
      return;
    }
    if (value) st.add(assetKey, { id: newDrawingId(), type: "text", points: [draft.point], text: value, createdAt: Date.now() });
  };

  const editText = (d: Drawing) => {
    if (d.type !== "text" || locked) return;
    useDrawingStore.getState().select(d.id);
    setTextDraft({ point: d.points[0], value: d.text ?? "", editId: d.id });
  };

  /* ---------------- drag titik kontrol & badan ---------------- */

  const startDrag = (d: Drawing, target: DragTarget) => (e: React.MouseEvent) => {
    if (!editable || e.button !== 0) return;
    // Jangan sampai chart di bawahnya ikut pan, dan jangan memulai seleksi teks.
    e.stopPropagation();
    e.preventDefault();
    useDrawingStore.getState().select(d.id);
    // Handle menghormati Weak Magnet; badan shape digeser bebas.
    const start = pointAt(e.clientX, e.clientY, target.kind === "handle");
    if (!start) return;
    const session = beginDrag(d, target, start);
    dragRef.current = session;
    setDrag(session);
  };

  // Selama drag: listener di window supaya kursor boleh keluar dari shape/kanvas.
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => {
      const s = dragRef.current;
      if (!s) return;
      e.preventDefault();
      const p = pointAt(e.clientX, e.clientY, s.target.kind === "handle");
      if (!p) return;
      const next = dragTo(s, p, barsRef.current);
      dragRef.current = next;
      setDrag(next);
    };
    const onUp = (e: MouseEvent) => {
      const s = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      e.stopPropagation();
      if (!s) return;
      const result = endDrag(s);
      // Satu kali update = satu langkah Undo untuk seluruh drag.
      if (result) useDrawingStore.getState().update(assetKey, result.id, { points: result.points });
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp, true);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp, true);
    };
  }, [dragging, pointAt, assetKey]);

  /* ---------------- render ---------------- */

  if (!engine || size.width === 0) return null;
  const fmt = (v: number) => formatNumber(v, decimals);
  const W = size.width;
  const selected = selectedId ? (drawings.find((d) => d.id === selectedId) ?? null) : null;

  const renderShape = (raw: Drawing, preview = false) => {
    // Selama drag, tampilkan titik sementara dari state lokal.
    const d = drag && drag.id === raw.id ? { ...raw, points: drag.points } : raw;
    const sel = d.id === selectedId;
    const st = resolveStyle(d, palette.accent);
    const stroke = st.color;
    const sw = st.width + (sel ? 0.75 : 0);
    const dash = dashArray(st.dash, st.width);
    const canEdit = !preview && editable;
    const bodyProps = canEdit
      ? { onMouseDown: startDrag(raw, { kind: "body" }), style: { pointerEvents: "stroke" as const, cursor: drag?.id === d.id ? "grabbing" : "move" }, "data-body": d.id }
      : {};
    const fillBodyProps = canEdit ? { ...bodyProps, style: { ...bodyProps.style, pointerEvents: "all" as const } } : {};
    const [a, b] = d.points;
    const ax = toX(a.time);
    const ay = toY(a.price);
    if (ax === null || ay === null) return null;
    const bx = b ? toX(b.time) : null;
    const by = b ? toY(b.price) : null;
    const key = preview ? "preview" : d.id;

    // Titik kontrol: lingkaran r=5 dengan area klik r=11 di setiap titik.
    const handle = (i: number, x: number, y: number) =>
      canEdit && sel ? (
        <g key={`h${i}`} data-handle={i} onMouseDown={startDrag(raw, { kind: "handle", index: i })} style={{ pointerEvents: "all", cursor: drag ? "grabbing" : "grab" }}>
          <circle cx={x} cy={y} r={11} fill="transparent" />
          <circle cx={x} cy={y} r={5} fill={palette.bg} stroke={stroke} strokeWidth={2} />
        </g>
      ) : null;
    const twoHandles = () => (bx === null || by === null ? null : [handle(0, ax, ay), handle(1, bx, by)]);
    const previewDots = preview && bx !== null && by !== null ? [<circle key="a" cx={ax} cy={ay} r={3.5} fill={stroke} />, <circle key="b" cx={bx} cy={by} r={3.5} fill={stroke} />] : null;

    switch (d.type) {
      case "trend":
        if (bx === null || by === null) return null;
        return (
          <g key={key} data-drawing={d.type} data-id={d.id}>
            <line x1={ax} y1={ay} x2={bx} y2={by} stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />
            <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth={12} {...bodyProps} />
            {previewDots}
            {twoHandles()}
          </g>
        );
      case "hline": {
        const hx = Math.min(Math.max(ax, 12), W - 90);
        return (
          <g key={key} data-drawing={d.type} data-id={d.id}>
            <line x1={0} y1={ay} x2={W} y2={ay} stroke={stroke} strokeWidth={sw} strokeDasharray={dash} />
            <line x1={0} y1={ay} x2={W} y2={ay} stroke="transparent" strokeWidth={12} {...bodyProps} />
            <rect x={W - 74} y={ay - 9} width={72} height={18} rx={3} fill={stroke} {...fillBodyProps} />
            <text x={W - 38} y={ay + 4} textAnchor="middle" fontSize={10} fill="#fff" className="num" pointerEvents="none">
              {fmt(a.price)}
            </text>
            {handle(0, hx, ay)}
          </g>
        );
      }
      case "fib": {
        if (bx === null || by === null) return null;
        const x1 = Math.min(ax, bx);
        const x2 = Math.max(ax, bx, x1 + 40);
        return (
          <g key={key} data-drawing={d.type} data-id={d.id}>
            <line x1={ax} y1={ay} x2={bx} y2={by} stroke={stroke} strokeWidth={1} strokeDasharray="3 3" />
            <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth={10} {...bodyProps} />
            {fibLevels(a, b).map(({ level, price }) => {
              const y = toY(price);
              if (y === null) return null;
              return (
                <g key={level}>
                  <line x1={x1} y1={y} x2={x2} y2={y} stroke={stroke} strokeWidth={level === 0.5 || level === 0.618 ? sw + 0.5 : st.width} strokeDasharray={dash} opacity={0.9} />
                  <line x1={x1} y1={y} x2={x2} y2={y} stroke="transparent" strokeWidth={8} {...bodyProps} />
                  <text x={x1 + 4} y={y - 3} fontSize={10} fill={stroke} className="num" pointerEvents="none">
                    {level} ({fmt(price)})
                  </text>
                </g>
              );
            })}
            {twoHandles()}
          </g>
        );
      }
      case "measure": {
        if (bx === null || by === null) return null;
        const m = measure(bars, a, b);
        const up = m.delta >= 0;
        const fill = d.style?.color ?? (up ? palette.up : palette.down);
        const x = Math.min(ax, bx);
        const y = Math.min(ay, by);
        const w = Math.max(Math.abs(bx - ax), 1);
        const h = Math.max(Math.abs(by - ay), 1);
        const label = `${m.delta >= 0 ? "+" : "−"}${fmt(Math.abs(m.delta))} (${formatPct(m.pct)}) · ${m.bars} bar`;
        return (
          <g key={key} data-drawing={d.type} data-id={d.id}>
            <rect x={x} y={y} width={w} height={h} fill={fill} fillOpacity={0.12} stroke={fill} strokeWidth={sw} strokeDasharray={dash} {...fillBodyProps} />
            <rect x={x + w / 2 - 80} y={up ? y - 22 : y + h + 4} width={160} height={18} rx={3} fill={fill} pointerEvents="none" />
            <text x={x + w / 2} y={up ? y - 9 : y + h + 17} textAnchor="middle" fontSize={10} fill="#fff" className="num" data-testid="measure-label" pointerEvents="none">
              {label}
            </text>
            {twoHandles()}
          </g>
        );
      }
      case "rect": {
        if (bx === null || by === null) return null;
        return (
          <g key={key} data-drawing={d.type} data-id={d.id}>
            <rect
              x={Math.min(ax, bx)}
              y={Math.min(ay, by)}
              width={Math.max(Math.abs(bx - ax), 1)}
              height={Math.max(Math.abs(by - ay), 1)}
              fill={stroke}
              fillOpacity={0.1}
              stroke={stroke}
              strokeWidth={sw}
              strokeDasharray={dash}
              {...fillBodyProps}
            />
            {previewDots}
            {twoHandles()}
          </g>
        );
      }
      case "text": {
        const editing = textDraft?.editId === d.id;
        return (
          <g key={key} data-drawing={d.type} data-id={d.id}>
            {!editing && (
              <text
                x={ax + 4}
                y={ay - 4}
                fontSize={11 + st.width}
                fill={stroke}
                fontWeight={600}
                textDecoration={sel ? "underline" : undefined}
                {...(canEdit ? { ...fillBodyProps, onDoubleClick: (e: React.MouseEvent) => (e.stopPropagation(), editText(raw)) } : {})}
              >
                {d.text}
              </text>
            )}
            <circle cx={ax} cy={ay} r={2.5} fill={stroke} />
            {handle(0, ax, ay)}
          </g>
        );
      }
    }
  };

  const preview: Drawing | null =
    drawingActive && pending.length > 0 && hover
      ? { id: "preview", type: tool as ShapeType, points: [...pending, hover], createdAt: 0 }
      : null;

  const applyStyle = (patch: DrawingStyle) => {
    if (!selected) return;
    useDrawingStore.getState().update(assetKey, selected.id, { style: mergeStyle(selected, patch) });
  };
  const selStyle = selected ? resolveStyle(selected, palette.accent) : null;

  return (
    // pointer-events-none: wrapper tidak boleh menelan drag/wheel milik kanvas Lightweight Charts.
    // Hanya SVG (saat menggambar), shape/handle yang bisa diedit, toolbar konteks, dan input teks yang menangkap event.
    <div data-testid="drawing-layer" className="pointer-events-none absolute top-0 left-0 z-10" style={{ width: size.width, height: size.height }}>
      <svg
        ref={svgRef}
        width={size.width}
        height={size.height}
        data-testid="drawing-overlay"
        data-tool={tool}
        className={cn(drawingActive && "cursor-crosshair", drag && "cursor-grabbing")}
        style={{ pointerEvents: drawingActive ? "all" : "none" }}
        onClick={onClick}
        onMouseMove={(e) => drawingActive && setHover(localPoint(e))}
        onMouseLeave={() => setHover(null)}
      >
        {!hidden && drawings.map((d) => renderShape(d))}
        {preview && renderShape(preview, true)}
        {drawingActive &&
          pending.map((p, i) => {
            const x = toX(p.time);
            const y = toY(p.price);
            return x === null || y === null ? null : <circle key={i} cx={x} cy={y} r={3.5} fill={palette.accent} />;
          })}
      </svg>

      {selected && selStyle && editable && (
        <div
          data-testid="drawing-context-toolbar"
          role="toolbar"
          aria-label="Edit gambar terpilih"
          className="pointer-events-auto absolute top-2 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-md border border-line-strong bg-panel/95 px-1.5 py-1 shadow-lg backdrop-blur"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-0.5" role="group" aria-label="Warna">
            {DRAWING_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-label={`Warna ${c.label}`}
                aria-pressed={selStyle.color === c.hex}
                onClick={() => applyStyle({ color: c.hex })}
                className={cn("h-5 w-5 rounded-full border-2", selStyle.color === c.hex ? "border-fg" : "border-transparent hover:border-line-strong")}
                style={{ background: c.hex }}
              />
            ))}
          </div>
          <span className="mx-0.5 h-4 w-px bg-line" />
          <div className="flex items-center gap-0.5" role="group" aria-label="Ketebalan garis">
            {DRAWING_WIDTHS.map((w) => (
              <button
                key={w}
                type="button"
                aria-label={`Ketebalan ${w}px`}
                aria-pressed={selected.style?.width === w}
                onClick={() => applyStyle({ width: w })}
                className={cn("flex h-6 w-7 items-center justify-center rounded-sm", selected.style?.width === w ? "bg-accent-soft" : "hover:bg-hover")}
              >
                <span className="block w-4 rounded-full bg-fg" style={{ height: w }} />
              </button>
            ))}
          </div>
          <span className="mx-0.5 h-4 w-px bg-line" />
          <div className="flex items-center gap-0.5" role="group" aria-label="Gaya garis">
            {DRAWING_DASHES.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-label={`Garis ${g.label}`}
                aria-pressed={selStyle.dash === g.id}
                onClick={() => applyStyle({ dash: g.id })}
                className={cn("flex h-6 w-8 items-center justify-center rounded-sm", selStyle.dash === g.id ? "bg-accent-soft" : "hover:bg-hover")}
              >
                <svg width="20" height="4" aria-hidden="true">
                  <line x1="0" y1="2" x2="20" y2="2" stroke="currentColor" strokeWidth="2" strokeDasharray={dashArray(g.id, 1.5)} className="text-fg" />
                </svg>
              </button>
            ))}
          </div>
          <span className="mx-0.5 h-4 w-px bg-line" />
          {selected.type === "text" && (
            <button
              type="button"
              aria-label="Edit teks"
              title="Edit teks"
              onClick={() => editText(selected)}
              className="flex h-6 w-6 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-fg"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label="Hapus gambar"
            title="Hapus gambar"
            onClick={() => useDrawingStore.getState().remove(assetKey, selected.id)}
            className="flex h-6 w-6 items-center justify-center rounded-sm text-muted hover:bg-down/10 hover:text-down"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {textDraft &&
        (() => {
          const x = toX(textDraft.point.time) ?? 0;
          const y = toY(textDraft.point.price) ?? 0;
          // Jaga input tetap di dalam kanvas (lebar input 192px, tinggi 24px).
          const left = Math.max(0, Math.min(x + 4, size.width - 196));
          const top = Math.max(0, Math.min(y - 26, size.height - 26));
          return (
            <input
              autoFocus
              value={textDraft.value}
              maxLength={80}
              placeholder="Catatan, Enter untuk simpan"
              aria-label={textDraft.editId ? "Edit teks catatan" : "Teks catatan"}
              onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitText();
                if (e.key === "Escape") {
                  draftRef.current = null;
                  setTextDraft(null);
                }
              }}
              onBlur={commitText}
              onMouseDown={(e) => e.stopPropagation()}
              className="pointer-events-auto absolute h-6 w-48 rounded-sm border border-accent bg-panel px-1.5 text-xs text-fg outline-none"
              style={{ left, top }}
              data-testid="text-draft"
            />
          );
        })()}
    </div>
  );
}
