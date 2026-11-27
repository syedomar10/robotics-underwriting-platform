/**
 * Typed visual variants and their class recipes (defined in styles/surfaces.css).
 * Pages pick a variant; they never assemble style strings themselves.
 */
export type Surface = "glass" | "dense" | "solid" | "editorial" | "sunken" | "transparent";
export type Density = "comfortable" | "compact" | "none";
export type Radius = "card" | "panel" | "control";
export type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive" | "accent";
export type Size = "sm" | "md" | "lg";
export type Tone = "neutral" | "accent" | "positive" | "warning" | "critical";
export type Status = "verified" | "pending" | "warning" | "unavailable" | "illustrative" | "info" | "error";

export const SURFACE_CLASS: Record<Surface, string> = {
  glass: "surface-glass",
  dense: "surface-glass-dense",
  solid: "surface-solid",
  editorial: "surface-editorial",
  sunken: "surface-sunken",
  transparent: "surface-transparent",
};
export const DENSITY_CLASS: Record<Density, string> = { comfortable: "pad-comfortable", compact: "pad-compact", none: "" };
export const RADIUS_CLASS: Record<Radius, string> = { card: "radius-card", panel: "radius-panel", control: "radius-control" };
export const BUTTON_CLASS: Record<ButtonVariant, string> = {
  primary: "btn btn-primary",
  secondary: "btn btn-secondary",
  ghost: "btn btn-ghost",
  destructive: "btn btn-destructive",
  accent: "btn btn-accent",
};
export const SIZE_CLASS: Record<Size, string> = { sm: "btn-sm", md: "", lg: "btn-lg" };
export const TONE_CLASS: Record<Tone, string> = {
  neutral: "tone-neutral",
  accent: "tone-accent",
  positive: "tone-positive",
  warning: "tone-warning",
  critical: "tone-critical",
};

/** Status → tone + glyph shape, so status is never conveyed by colour alone (the label carries it, the glyph reinforces it). */
export const STATUS_STYLE: Record<Status, { tone: Tone; glyph: "dot" | "ring" | "square" | "diamond" }> = {
  verified: { tone: "positive", glyph: "dot" },
  pending: { tone: "accent", glyph: "ring" },
  info: { tone: "accent", glyph: "ring" },
  warning: { tone: "warning", glyph: "diamond" },
  illustrative: { tone: "warning", glyph: "diamond" },
  unavailable: { tone: "neutral", glyph: "square" },
  error: { tone: "critical", glyph: "square" },
};
