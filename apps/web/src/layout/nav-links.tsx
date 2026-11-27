"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS } from "../config/navigation";

/** Renders the navigation items; only adds the active-state attribute. */
export function NavLinks() {
  const path = usePathname();
  return (
    <>
      {NAV_ITEMS.map((item) =>
        item.kind === "external" ? (
          <a key={item.href} href={item.href} className="nav-link">{item.label}</a>
        ) : (
          <Link key={item.href} href={item.href} className="nav-link" aria-current={path === item.href || path.startsWith(`${item.href}/`) ? "page" : undefined}>{item.label}</Link>
        ),
      )}
    </>
  );
}
