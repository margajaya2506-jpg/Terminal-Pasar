import { describe, expect, it } from "vitest";
import { REMEASURE_DELAY_MS, scheduleRemeasure, type RemeasureScheduler } from "../remeasure";

function fakeScheduler() {
  let id = 0;
  const frames = new Map<number, () => void>();
  const timers = new Map<number, { cb: () => void; ms: number }>();
  const s: RemeasureScheduler = {
    raf: (cb) => (frames.set(++id, cb), id),
    caf: (i) => void frames.delete(i),
    setTimer: (cb, ms) => (timers.set(++id, { cb, ms }), id) as unknown as ReturnType<typeof setTimeout>,
    clearTimer: (i) => void timers.delete(i as unknown as number),
  };
  const flushFrame = () => {
    const pending = [...frames.entries()];
    frames.clear();
    for (const [, cb] of pending) cb();
  };
  const flushTimers = () => {
    const pending = [...timers.values()];
    timers.clear();
    for (const t of pending) t.cb();
  };
  return { s, frames, timers, flushFrame, flushTimers };
}

describe("scheduleRemeasure", () => {
  it("mengukur di 2 frame berturut-turut lalu sekali lagi lewat timer 120 ms", () => {
    const f = fakeScheduler();
    let n = 0;
    scheduleRemeasure(() => n++, f.s);
    expect(n).toBe(0);
    expect([...f.timers.values()][0].ms).toBe(REMEASURE_DELAY_MS);
    expect(REMEASURE_DELAY_MS).toBe(120);
    f.flushFrame();
    expect(n).toBe(1);
    expect(f.frames.size).toBe(1); // frame kedua dijadwalkan
    f.flushFrame();
    expect(n).toBe(2);
    f.flushTimers();
    expect(n).toBe(3);
  });

  it("cleanup membatalkan frame dan timer yang belum jalan", () => {
    const f = fakeScheduler();
    let n = 0;
    const cancel = scheduleRemeasure(() => n++, f.s);
    f.flushFrame();
    cancel();
    expect(f.frames.size).toBe(0);
    expect(f.timers.size).toBe(0);
    f.flushFrame();
    f.flushTimers();
    expect(n).toBe(1);
  });
});
