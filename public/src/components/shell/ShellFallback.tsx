import { Skeleton } from "@/components/ui/Skeleton";

/** Kerangka saat parameter URL dibaca (Suspense fallback). */
export function ShellFallback() {
  return (
    <div className="flex h-dvh flex-col">
      <div className="h-12 shrink-0 border-b border-line bg-panel" />
      <div className="flex min-h-0 flex-1">
        <div className="flex-1 space-y-3 p-4">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-7 w-full max-w-2xl" />
          <Skeleton className="h-40 w-full" />
        </div>
        <div className="hidden w-[340px] border-l border-line bg-panel lg:block" />
        <div className="w-11 border-l border-line bg-panel" />
      </div>
    </div>
  );
}
