import type { ComponentPropsWithoutRef, ElementType } from "react";
import { cn } from "./cn";
import { DENSITY_CLASS, RADIUS_CLASS, SURFACE_CLASS, type Density, type Radius, type Surface } from "./variants";

type Tag = "div" | "section" | "article" | "aside" | "li" | "header" | "nav" | "form" | "figure";
type SurfaceProps<T extends Tag> = { as?: T; surface?: Surface; density?: Density; radius?: Radius } & ComponentPropsWithoutRef<T>;

/** Generic surface. Prefer the named wrappers below in page code. */
export function SurfacePanel<T extends Tag = "div">({ as, surface = "solid", density = "comfortable", radius, className, ...rest }: SurfaceProps<T>) {
  const Component = (as ?? "div") as ElementType;
  return <Component {...rest} className={cn(SURFACE_CLASS[surface], DENSITY_CLASS[density], radius && RADIUS_CLASS[radius], className)} />;
}

/** Optical Liquid Glass. Use `surface="dense"` for tables, forms and catalogue data. */
export function LiquidGlassCard<T extends Tag = "div">({ surface = "glass", ...rest }: SurfaceProps<T>) {
  return <SurfacePanel {...(rest as SurfaceProps<T>)} surface={surface} />;
}
