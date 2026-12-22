import { describe, expect, it } from "vitest";
import { LABEL_CHAR_PX, ellipsize, fitSetupLabel, labelMaxWidth, setupLabelMode } from "../setupLabels";

const FULL = "TP1 · 64.250,50 (+2,35% · 1,8R)";

describe("setupLabels", () => {
  it("mode: penuh ≥ 210 px, ringkas < 210 px, sembunyi < 110 px", () => {
    expect(setupLabelMode(400)).toBe("full");
    expect(setupLabelMode(210)).toBe("full");
    expect(setupLabelMode(209)).toBe("compact");
    expect(setupLabelMode(110)).toBe("compact");
    expect(setupLabelMode(109)).toBe("hidden");
    expect(setupLabelMode(Number.NaN)).toBe("hidden");
  });

  it("kotak sempit memakai label ringkas, kotak lebar memakai label penuh", () => {
    expect(fitSetupLabel(FULL, "TP1", 500)).toBe(FULL);
    expect(fitSetupLabel(FULL, "TP1", 180)).toBe("TP1");
    expect(fitSetupLabel(FULL, "TP1", 100)).toBeNull();
  });

  it("label penuh dipotong dengan … agar tidak melewati padding kanan aman", () => {
    for (const w of [210, 230, 260]) {
      const out = fitSetupLabel(FULL, "TP1", w)!;
      expect(Array.from(out).length * LABEL_CHAR_PX).toBeLessThanOrEqual(labelMaxWidth(w));
      if (out !== FULL) expect(out.endsWith("…")).toBe(true);
    }
    expect(ellipsize("ENTRY", 100)).toBe("ENTRY");
    expect(ellipsize("ABCDEFGH", 4 * LABEL_CHAR_PX)).toBe("ABC…");
    expect(ellipsize("ABC", 1)).toBe("");
  });
});
