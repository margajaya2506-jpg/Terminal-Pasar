"use client";

import { useEffect, useRef } from "react";

export interface RemeasureScheduler {
  raf: (cb: () => void) => number;
  caf: (id: number) => void;
  setTimer: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer: (id: ReturnType<typeof setTimeout>) => void;
}

/** Jeda timer cadangan setelah 2 frame, untuk chart yang baru selesai menata ulang skala harga. */
export const REMEASURE_DELAY_MS = 120;

/**
 * Jadwalkan pengukuran ulang: 2 frame `requestAnimationFrame` berturut-turut plus satu
 * `setTimeout(measure, 120)`. Mengembalikan fungsi pembersih yang membatalkan semuanya.
 */
export function scheduleRemeasure(measure: () => void, s: RemeasureScheduler): () => void {
  let frame2 = 0;
  const frame1 = s.raf(() => {
    measure();
    frame2 = s.raf(measure);
  });
  const timer = s.setTimer(measure, REMEASURE_DELAY_MS);
  return () => {
    s.caf(frame1);
    if (frame2) s.caf(frame2);
    s.clearTimer(timer);
  };
}

const browserScheduler = (): RemeasureScheduler => ({
  raf: (cb) => requestAnimationFrame(cb),
  caf: (id) => cancelAnimationFrame(id),
  setTimer: (cb, ms) => setTimeout(cb, ms),
  clearTimer: (id) => clearTimeout(id),
});

/**
 * Paksa `measure()` setiap kali `syncKey` berubah (Reset / Log / Auto / jumlah bar),
 * supaya overlay langsung menempel lagi pada sumbu harga yang baru.
 */
export function useSyncRemeasure(syncKey: string | undefined, enabled: boolean, measure: () => void) {
  const measureRef = useRef(measure);
  measureRef.current = measure;
  useEffect(() => {
    if (!enabled || syncKey === undefined) return;
    return scheduleRemeasure(() => measureRef.current(), browserScheduler());
  }, [syncKey, enabled]);
}
