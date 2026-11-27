import type { ReactNode } from "react";
import { cn } from "./cn";

/** Label + tabular value. `missing` renders the value muted so unknown data stays visibly unknown. */
export function TechnicalMetric({ label, value, note, missing = false, size = "md", className }: { label: ReactNode; value: ReactNode; note?: ReactNode; missing?: boolean; size?: "sm" | "md" | "lg"; className?: string }) {
  const valueClass = size === "lg" ? "text-3xl font-semibold tracking-tight" : size === "sm" ? "text-sm font-semibold" : "text-base font-semibold";
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="truncate text-[0.72rem] text-fg-muted">{label}</dt>
      <dd className={cn("num mt-0.5", missing ? "text-sm font-normal text-fg-muted" : cn("text-fg", valueClass))}>{value}</dd>
      {note ? <dd className="type-meta mt-0.5">{note}</dd> : null}
    </div>
  );
}
