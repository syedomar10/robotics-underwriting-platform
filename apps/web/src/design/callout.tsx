import type { ReactNode } from "react";
import { cn } from "./cn";
import { TONE_CLASS, type Tone } from "./variants";

/** Inline notice (disclaimers, scope warnings). Page copy is passed in unchanged; this only frames it. */
export function Callout({ tone = "warning", role, className, children }: { tone?: Tone; role?: "alert" | "status" | "note"; className?: string; children: ReactNode }) {
  return (
    <div role={role} className={cn("callout", TONE_CLASS[tone], className)}>
      <div className="callout-body">{children}</div>
    </div>
  );
}
