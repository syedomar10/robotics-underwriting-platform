import type { ComponentPropsWithoutRef, ElementType } from "react";
import { cn } from "./cn";
import { DENSITY_CLASS, SURFACE_CLASS, type Density, type Surface } from "./variants";

type Tag = "div" | "li" | "article" | "section";

/**
 * Card with a pointer spotlight on its border and interior. Server-renderable: the pointer position is
 * written as CSS variables by the single <SpotlightTracker /> mounted in the layout, so there are no
 * per-card listeners and no React re-renders. Touch devices and reduced motion get no effect (CSS).
 */
export function SpotlightCard<T extends Tag = "div">({ as, surface = "dense", density = "comfortable", className, ...rest }: { as?: T; surface?: Surface; density?: Density } & ComponentPropsWithoutRef<T>) {
  const Component = (as ?? "div") as ElementType;
  return <Component {...rest} data-spotlight="" className={cn(SURFACE_CLASS[surface], DENSITY_CLASS[density], "spotlight", className)} />;
}
