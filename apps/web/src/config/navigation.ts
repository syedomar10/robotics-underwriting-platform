/** Navigation definition, kept apart from the dock that renders it. Destinations are unchanged. */
export type NavItem = { label: string; href: string; kind: "app" | "external" };

export const NAV_ITEMS: NavItem[] = [
  // Served by the marketplace app through a rewrite, so it stays a plain <a>.
  { label: "Marketplace", href: "/marketplace", kind: "external" },
  { label: "Help me automate", href: "/automate", kind: "app" },
];
