"use client";

import { useEffect, useRef } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { SOUND_LABEL, type SoundEvent } from "@/lib/audio/soundFx";
import { cn } from "@/lib/cn";
import { SOUND_VOLUME_MAX, SOUND_VOLUME_MIN, triggerSound, useSoundStore } from "@/store/useSoundStore";

const TEST_SOUNDS: SoundEvent[] = ["entry", "tp1", "tp2", "sl"];

/** Tombol speaker di toolbar Supercharts (ikon mengikuti status mute). */
export function SoundButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const enabled = useSoundStore((s) => s.enabled);
  const Icon = enabled ? Volume2 : VolumeX;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-haspopup="dialog"
      data-testid="sound-button"
      data-enabled={enabled ? "true" : "false"}
      title={enabled ? "Efek suara aktif" : "Efek suara dimatikan"}
      className={cn(
        "flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent",
        open ? "bg-accent-soft text-accent" : enabled ? "text-muted hover:bg-hover hover:text-fg" : "text-subtle hover:bg-hover hover:text-fg",
      )}
    >
      <Icon className="h-4 w-4" aria-hidden />
      <span className="sr-only">Pengaturan efek suara</span>
    </button>
  );
}

/** Popover mini: on/off, volume, dan tombol uji suara. Ditutup dengan Escape atau klik di luar. */
export function SoundPopover({ onClose }: { onClose: () => void }) {
  const { enabled, volume, toggleEnabled, setVolume } = useSoundStore();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node | null;
      if (!ref.current || !t || ref.current.contains(t)) return;
      if ((t as HTMLElement).closest?.('[data-testid="sound-button"]')) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Efek suara"
      data-testid="sound-popover"
      className="absolute top-11 right-2 z-50 w-60 space-y-2.5 rounded-md border border-line-strong bg-panel p-3 text-xs shadow-lg"
    >
      <label className="flex items-center justify-between gap-2">
        <span className="font-medium text-fg">Efek Suara</span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={toggleEnabled}
          data-testid="sound-toggle"
          className={cn("relative h-4 w-8 rounded-full transition-colors", enabled ? "bg-accent" : "bg-line-strong")}
        >
          <span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all", enabled ? "left-4" : "left-0.5")} />
          <span className="sr-only">{enabled ? "On" : "Off"}</span>
        </button>
      </label>
      <label className={cn("block space-y-1", !enabled && "opacity-50")}>
        <span className="flex justify-between text-muted">
          Volume <span className="num text-fg">{Math.round(volume * 100)}%</span>
        </span>
        <input
          type="range"
          min={SOUND_VOLUME_MIN}
          max={SOUND_VOLUME_MAX}
          step={0.05}
          value={volume}
          disabled={!enabled}
          onChange={(e) => setVolume(Number(e.target.value))}
          data-testid="sound-volume"
          aria-label="Volume efek suara"
          className="w-full accent-[var(--color-accent)]"
        />
      </label>
      <div className="space-y-1">
        <div className="text-muted">Uji Suara</div>
        <div className="grid grid-cols-4 gap-1">
          {TEST_SOUNDS.map((ev) => (
            <button
              key={ev}
              type="button"
              disabled={!enabled}
              onClick={() => triggerSound(ev)}
              data-testid="sound-test"
              data-event={ev}
              className="rounded-sm border border-line px-1 py-1 text-[10px] font-medium text-fg hover:bg-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {SOUND_LABEL[ev]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
