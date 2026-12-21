"use client";

import {
  Crosshair,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  Magnet,
  Minus,
  MoveUpRight,
  PencilRuler,
  Redo2,
  Ruler,
  Spline,
  Square,
  Trash2,
  Type,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { canRedo, canUndo, emptyDoc } from "@/lib/drawing/history";
import type { DrawingTool } from "@/lib/drawing/types";
import { useDrawingStore } from "@/store/useDrawingStore";

export const DRAWING_TOOLS: { id: DrawingTool; label: string; Icon: LucideIcon }[] = [
  { id: "cursor", label: "Crosshair / Select (Esc)", Icon: Crosshair },
  { id: "trend", label: "Trend Line (2 klik)", Icon: MoveUpRight },
  { id: "hline", label: "Horizontal Line (1 klik)", Icon: Minus },
  { id: "fib", label: "Fibonacci Retracement (2 klik)", Icon: Spline },
  { id: "measure", label: "Price Range / Measure (2 klik)", Icon: Ruler },
  { id: "rect", label: "Rectangle / Zone (2 klik)", Icon: Square },
  { id: "text", label: "Text Note (1 klik)", Icon: Type },
];

export function DrawingToolbar({ assetKey }: { assetKey: string }) {
  const tool = useDrawingStore((s) => s.tool);
  const magnet = useDrawingStore((s) => s.magnet);
  const stay = useDrawingStore((s) => s.stayInDrawingMode);
  const locked = useDrawingStore((s) => s.locked);
  const hidden = useDrawingStore((s) => s.hidden);
  const doc = useDrawingStore((s) => s.docs[assetKey]) ?? emptyDoc();
  const st = useDrawingStore.getState;

  return (
    <div
      className="scrollbar-thin flex w-11 shrink-0 flex-col items-center gap-0.5 overflow-y-auto border-r border-line bg-panel py-2"
      role="toolbar"
      aria-label="Drawing tools"
      aria-orientation="vertical"
    >
      {DRAWING_TOOLS.map(({ id, label, Icon }) => (
        <IconButton key={id} label={label} active={tool === id} disabled={locked && id !== "cursor"} onClick={() => st().setTool(id)}>
          <Icon className="h-4 w-4" />
        </IconButton>
      ))}
      <span className="my-1 h-px w-6 bg-line" />
      <IconButton label="Weak Magnet (snap ke OHLC)" active={magnet} onClick={() => st().toggleMagnet()}>
        <Magnet className="h-4 w-4" />
      </IconButton>
      <IconButton label="Stay in Drawing Mode" active={stay} onClick={() => st().toggleStay()}>
        <PencilRuler className="h-4 w-4" />
      </IconButton>
      <IconButton label={locked ? "Unlock All Drawings" : "Lock All Drawings"} active={locked} onClick={() => st().toggleLock()}>
        {locked ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}
      </IconButton>
      <IconButton label={hidden ? "Show All Drawings" : "Hide All Drawings"} active={hidden} onClick={() => st().toggleHidden()}>
        {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </IconButton>
      <span className="my-1 h-px w-6 bg-line" />
      <IconButton label="Undo (Ctrl+Z)" disabled={!canUndo(doc) || locked} onClick={() => st().undo(assetKey)}>
        <Undo2 className="h-4 w-4" />
      </IconButton>
      <IconButton label="Redo (Ctrl+Y)" disabled={!canRedo(doc) || locked} onClick={() => st().redo(assetKey)}>
        <Redo2 className="h-4 w-4" />
      </IconButton>
      <IconButton label="Remove All Drawings" disabled={doc.drawings.length === 0 || locked} onClick={() => st().clear(assetKey)}>
        <Trash2 className="h-4 w-4" />
      </IconButton>
      <span className="num mt-auto pt-2 text-[9px] text-subtle" title="Jumlah gambar pada simbol ini">
        {doc.drawings.length}
      </span>
    </div>
  );
}
