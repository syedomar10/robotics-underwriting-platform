import type { ReactNode } from "react";
import { cn } from "./cn";
import { STATUS_STYLE, TONE_CLASS, type Status, type Tone } from "./variants";

/** Compact status label. The text is the status; colour and glyph only reinforce it. */
export function StatusBadge({ status, tone, children, className }: { status?: Status; tone?: Tone; children: ReactNode; className?: string }) {
  const style = status ? STATUS_STYLE[status] : { tone: tone ?? "neutral", glyph: "dot" as const };
  return (
    <span className={cn("badge", TONE_CLASS[tone ?? style.tone], className)}>
      <span className="badge-glyph" data-shape={style.glyph} aria-hidden="true" />
      {children}
    </span>
  );
}
