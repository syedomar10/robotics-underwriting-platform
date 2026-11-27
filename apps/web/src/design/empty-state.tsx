import type { ReactNode } from "react";
import { cn } from "./cn";

/** Empty / no-results state. Copy is supplied by the page. */
export function EmptyState({ title, children, className }: { title?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("surface-sunken grid place-items-center gap-2 border-dashed px-6 py-14 text-center", className)}>
      <span aria-hidden="true" className="mb-1 grid size-10 place-items-center rounded-full border border-line text-fg-muted">○</span>
      {title ? <p className="font-medium text-fg">{title}</p> : null}
      {children ? <div className="max-w-xl text-sm text-fg-secondary">{children}</div> : null}
    </div>
  );
}
