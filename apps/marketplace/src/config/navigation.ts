import type { MessageKey } from "../i18n/en";

/** Navigation definition, kept apart from the dock that renders it. Destinations are unchanged. */
export type NavItem = { key: MessageKey; href: string; external?: false } | { key: MessageKey; external: true; path: string };

export const NAV_ITEMS: NavItem[] = [
  { key: "nav.explore", href: "/explore" },
  { key: "nav.applications", href: "/applications" },
  { key: "nav.compare", href: "/compare" },
  { key: "nav.findSolution", external: true, path: "/automate" },
  { key: "nav.quotations", href: "/rfq" },
  { key: "nav.suppliers", href: "/suppliers" },
];
