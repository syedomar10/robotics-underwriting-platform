import type { ReactNode } from "react";
import { cn } from "./cn";

/** Section heading with optional mono index/eyebrow, description and trailing actions. */
export function SectionHeader({ eyebrow, title, description, actions, as: Heading = "h2", size = "h2", className }: {
  eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode; as?: "h1" | "h2" | "h3"; size?: "h1" | "h2" | "h3" | "title"; className?: string;
}) {
  const type = size === "h1" ? "type-h1" : size === "h2" ? "type-h2" : size === "h3" ? "type-h3" : "type-title";
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-x-8 gap-y-4", className)}>
      <div className="min-w-0 max-w-3xl space-y-3">
        {eyebrow ? <p className="type-eyebrow">{eyebrow}</p> : null}
        <Heading className={type}>{title}</Heading>
        {description ? <div className="type-lead">{description}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
