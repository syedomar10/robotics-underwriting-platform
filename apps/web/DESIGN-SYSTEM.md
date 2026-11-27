# Web (Automation Advisor) design system

Presentation only. No business logic, data access, validation or calculation lives in any file listed here.
`apps/marketplace` has its own copy of the same system (no cross-directory imports); keep the two token files in step.

## Where things are

| What | Where |
|---|---|
| Tokens (colour, surfaces, type, radius, shadow, blur, motion, z-index, effects) | `styles/tokens.css` |
| Recipes (surfaces, buttons, pills, badges, fields, tables, nav dock) | `styles/surfaces.css` |
| Decorative effects (ambient light, grid, grain, spotlight) | `styles/effects.css` |
| Motion keyframes and presets | `styles/motion.css`, used via `src/design/motion.ts` |
| Primitives | `src/design/*` (import from `src/design`) |
| Navigation definition | `src/config/navigation.ts` |
| Chart colours (CSS variable references for SVG/inline styles) | `src/design/chart.ts` (`CHART`), series tokens `--chart-series-*` |
| Journey `Card`, `Button`, `Badge`, `Eyebrow` (same props as before) | `app/automate/ui.tsx` (compose primitives) |

## Tokens

Semantic CSS variables live on `:root` (`--background-primary`, `--text-secondary`, `--accent-primary`,
`--status-warning` ...). `@theme inline` turns them into Tailwind utilities that stay live `var()` references:

| Utility | Token |
|---|---|
| `bg-canvas` `bg-elevated` `bg-raised` `bg-sunken` `bg-hover` | backgrounds |
| `text-fg` `text-fg-secondary` `text-fg-muted` `text-fg-faint` | text (faint is decorative only) |
| `border-line` `border-line-strong` | borders |
| `text-accent` `bg-accent-subtle` `border-accent-line` | the one accent |
| `text-positive` / `-warning` / `-critical` / `-info`, `bg-*-subtle`, `border-*-line` | status |

Never use literal palette classes (`bg-slate-900`, `text-amber-700`) or hex values in components.
`--text-muted` is `#7e8695`, lifted from the brief's `#697180` so small text meets WCAG AA on every surface.

## Primitives and variants

| Primitive | Variants |
|---|---|
| `SurfacePanel`, `LiquidGlassCard` | `surface: glass \| dense \| solid \| editorial \| sunken \| transparent`, `density: comfortable \| compact \| none`, `radius`, `as` |
| `SpotlightCard` | same surface/density; pointer light written by one `SpotlightTracker` in the layout (no per-card state) |
| `LiquidButton` (`<button>`), `LiquidLink` (Next `<Link>`), `LiquidAnchor` (`<a>`) | `variant: primary \| secondary \| ghost \| destructive \| accent`, `size: sm \| md \| lg`, `block` |
| `LiquidPill`, `StaticPill` | `selected` |
| `StatusBadge` | `status: verified \| pending \| warning \| unavailable \| illustrative \| info \| error` or `tone` |
| `Callout` | `tone: neutral \| accent \| positive \| warning \| critical` |
| `SectionHeader` | `eyebrow`, `title`, `description`, `actions`, `as`, `size` |
| `TechnicalMetric` | `missing` renders unknown values muted, never as zero |
| `FormControl`, `FIELD`, `FIELD_LG` | label + native control + hint/error |
| `EmptyState`, `SkeletonState`, `AmbientBackground`, `LiquidNavDock` | |

Status is never colour alone: every badge has its text label plus a glyph shape (dot, ring, diamond, square).

## Surfaces

- **glass**: optical Liquid Glass (24 px blur, 185 % saturation, lit top/left edge, shaded bottom/right edge, inner highlight). Hero, navigation, key panels.
- **dense**: near-opaque glass (`rgba(14,17,23,.88)`, 18 px blur). Catalogue cards, filters, tables, forms.
- **solid / sunken**: no blur. Nested panels, metric strips.
- **editorial**: warm alabaster. Used sparingly: the "Help Me Automate" entry card. It re-points the semantic tokens, so every utility inside renders correctly on light.

## Typography

System font stack (no external font loading): `--font-sans`, `--font-display`, `--font-mono`.
Classes: `type-display`, `type-h1`, `type-h2`, `type-h3`, `type-title`, `type-lead`, `type-eyebrow` (mono uppercase), `type-meta`, `num` (tabular figures).

## Motion

`MOTION.enter` (page header on load), `MOTION.reveal` (section reveal at ~20 % visibility, scroll-driven, progressive enhancement), `MOTION.lift` (hover lift/press), `motion-dialog`, `motion-fade`. Easing `cubic-bezier(0.16,1,0.3,1)`. Pure CSS, so server components stay server components; no Framer Motion is needed.

## Responsive rules

Container max 1440 px with `--gutter` padding. Desktop navigation from `sm`, a native `<details>` menu below. The journey stepper scrolls horizontally on narrow screens. The financial terminal keeps its own responsive grid; charts read colours from `CHART`, so a theme change needs no chart edits.

## How to

- **Add a component**: compose primitives and recipes; if a new visual material is needed, add a recipe in `surfaces.css` that reads tokens, then a typed variant in `src/design/variants.ts`.
- **Change the accent**: edit `--accent-*` in `tokens.css` (and `--editorial-accent` for light surfaces). Nothing else.
- **Remove Liquid Glass**: in `surfaces.css`, give `.surface-glass`, `.surface-glass-dense`, `.btn-secondary` and `.nav-dock-bar` `background: var(--background-elevated)` and delete their `backdrop-filter` lines. Layout and components are unchanged.
- **Disable decorative effects**: `<html data-effects="off">`, or set `--ambient-opacity: 0; --grain-opacity: 0` in `tokens.css`, or remove `<AmbientBackground />` from `app/layout.tsx`. Pages are fully usable without them.
- **Disable motion**: `<html data-motion="off">`; `prefers-reduced-motion` is always honoured.
- **Add a theme**: add a `[data-theme="name"]` block in `tokens.css` that re-points the semantic variables (`[data-theme="light"]` is a light-first starting point; the nav dock and a few recipes still assume a dark canvas and need their own light values) and set the attribute on `<html>`.
- **Chart colours**: change `--chart-series-*` and the accent/status tokens; `src/design/chart.ts` only references them.
