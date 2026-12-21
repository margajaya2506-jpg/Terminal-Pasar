import { Suspense } from "react";
import { TerminalShell } from "@/components/shell/TerminalShell";
import { ShellFallback } from "@/components/shell/ShellFallback";

/**
 * Satu halaman (SPA). Tampilan ditentukan oleh URL query:
 *   /?view=markets&scope=ALL
 *   /?view=superchart&m=IDX&s=BBCA&iv=1D
 */
export default function Page() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <TerminalShell />
    </Suspense>
  );
}
