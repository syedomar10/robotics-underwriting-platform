"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS } from "../config/navigation";

/** Renders the navigation items; only adds the active-state attribute. Labels are resolved by the server layout. */
export function NavLinks({ labels, webUrl }: { labels: Record<string, string>; webUrl: string }) {
  const path = usePathname();
  return (
    <>
      {NAV_ITEMS.map((item) =>
        item.external ? (
          <a key={item.key} href={`${webUrl}${item.path}`} className="nav-link">{labels[item.key]}</a>
        ) : (
          <Link key={item.key} href={item.href} className="nav-link" aria-current={path === item.href || path.startsWith(`${item.href}/`) ? "page" : undefined}>{labels[item.key]}</Link>
        ),
      )}
    </>
  );
}
