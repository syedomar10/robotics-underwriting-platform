import type { Metadata } from "next";
import Link from "next/link";
import { NAV_ITEMS } from "../src/config/navigation";
import { AmbientBackground, LiquidNavDock, SpotlightTracker } from "../src/design";
import { t } from "../src/i18n";
import { NavLinks } from "../src/layout/nav-links";
import "./globals.css";

export const metadata: Metadata = { title: "Robotics Marketplace", description: "Independent industrial automation discovery, comparison and procurement platform." };

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";

export default function Layout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const labels = Object.fromEntries(NAV_ITEMS.map((n) => [n.key, t(n.key)]));
  return (
    <html lang="en">
      <body className="min-h-screen">
        <AmbientBackground />
        <SpotlightTracker />
        <div className="relative z-10 flex min-h-screen flex-col">
          <LiquidNavDock>
            <div className="container-page relative">
              <div className="nav-dock-bar">
                <Link href="/" className="nav-brand"><span className="nav-mark" aria-hidden="true" />Robotics Marketplace</Link>
                <nav aria-label="Main" className="hidden items-center gap-0.5 lg:flex">
                  <NavLinks labels={labels} webUrl={webUrl} />
                  <a href={webUrl} className="btn btn-secondary btn-sm ml-2">Platform home</a>
                </nav>
                <details className="nav-menu lg:hidden">
                  <summary aria-label="Open navigation menu"><span aria-hidden="true">☰</span> Menu</summary>
                  <nav aria-label="Main" className="nav-menu-panel">
                    <NavLinks labels={labels} webUrl={webUrl} />
                    <a href={webUrl} className="nav-link">Platform home</a>
                  </nav>
                </details>
              </div>
            </div>
          </LiquidNavDock>
          <div className="container-page flex-1 pb-16 pt-6 sm:pt-10">{children}</div>
          {modal}
          <footer className="border-t border-line">
            <div className="container-page flex flex-col gap-4 py-10 md:flex-row md:items-start md:justify-between">
              <p className="nav-brand text-sm"><span className="nav-mark" aria-hidden="true" />Robotics Marketplace</p>
              <p className="max-w-3xl text-xs leading-relaxed text-fg-muted">{t("footer.disclaimer")}</p>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
