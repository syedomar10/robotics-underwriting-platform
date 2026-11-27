/**
 * Chart colours as CSS variable references (values live in styles/tokens.css), so charts follow the
 * theme and the accent without touching chart code. Usable in SVG attributes and inline styles.
 */
export const CHART = {
  accent: "var(--accent-primary)",
  ink: "var(--text-primary)",
  secondary: "var(--text-secondary)",
  muted: "var(--text-muted)",
  faint: "var(--text-faint)",
  grid: "var(--chart-grid)",
  surface: "var(--background-elevated)",
  positive: "var(--status-success)",
  warning: "var(--status-warning)",
  critical: "var(--status-error)",
  purchase: "var(--chart-series-purchase)",
  lease: "var(--chart-series-lease)",
  rental: "var(--chart-series-rental)",
  raas: "var(--chart-series-raas)",
  scenarioBase: "var(--chart-scenario-base)",
  scenarioDownside: "var(--chart-scenario-downside)",
  scenarioEarly: "var(--chart-scenario-early)",
} as const;
