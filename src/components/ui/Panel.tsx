import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

interface PanelProps {
  id?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

/** Kartu seksi bergaya terminal: border 1px, header padat. */
export function Panel({ id, title, subtitle, actions, className, bodyClassName, children }: PanelProps) {
  return (
    <section id={id} className={cn("flex min-w-0 flex-col rounded-md border border-line bg-panel", className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-3 py-2">
          <div className="min-w-0">
            {title && (
              <h3 className="truncate text-[11px] font-semibold uppercase tracking-wider text-fg">{title}</h3>
            )}
            {subtitle && <p className="truncate text-[11px] text-muted">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
        </header>
      )}
      <div className={cn("min-h-0 flex-1", bodyClassName)}>{children}</div>
    </section>
  );
}
