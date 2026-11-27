import { cn } from "./cn";

/** Loading placeholder block. Purely visual; pair with an accessible busy state on the region. */
export function SkeletonState({ className, lines = 3 }: { className?: string; lines?: number }) {
  return (
    <div aria-hidden="true" className={cn("space-y-2", className)}>
      {Array.from({ length: lines }, (_, i) => <div key={i} className="h-3 animate-pulse rounded-full bg-hover" style={{ width: `${90 - i * 18}%` }} />)}
    </div>
  );
}
