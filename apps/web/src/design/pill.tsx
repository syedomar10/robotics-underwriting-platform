import Link from "next/link";
import type { ComponentPropsWithoutRef } from "react";
import { cn } from "./cn";

/** Rounded chip. Renders a link when `href` is given, else a span. */
export function LiquidPill({ selected, className, ...rest }: { selected?: boolean } & ComponentPropsWithoutRef<typeof Link>) {
  return <Link {...rest} data-selected={selected ? "true" : undefined} className={cn("pill", className)} />;
}

export function StaticPill({ className, ...rest }: ComponentPropsWithoutRef<"span">) {
  return <span {...rest} className={cn("pill", className)} />;
}
