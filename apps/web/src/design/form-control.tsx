import type { ReactNode } from "react";
import { cn } from "./cn";

/** Visible label + control + optional hint/error. The control element (name, validation, defaults) is passed in untouched. */
export function FormControl({ label, hint, error, children, className }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn("field-label", className)}>
      <span>{label}</span>
      {children}
      {hint ? <span className="type-meta mt-1 block">{hint}</span> : null}
      {error ? <span role="alert" className="mt-1 flex items-center gap-1.5 text-xs text-critical"><span aria-hidden="true">!</span>{error}</span> : null}
    </label>
  );
}

/** Class for a native input/select/textarea, so pages never repeat field styling. */
export const FIELD = "field";
export const FIELD_LG = "field field-lg";
