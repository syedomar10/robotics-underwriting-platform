import type { Metadata } from "next";
import Link from "next/link";
import { AmbientBackground, LiquidNavDock, SpotlightTracker } from "../src/design";
import { NavLinks } from "../src/layout/nav-links";
import "./globals.css";

export const metadata: Metadata = { title: "Automation Advisor", description: "Find out what to automate, with which robot, on which business model, or why not yet." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <div className="print:hidden"><AmbientBackground /></div>
        <SpotlightTracker />
        <div className="relative z-10 flex min-h-screen flex-col">
          <div className="print:hidden">
            <LiquidNavDock>
              <div className="container-page">
                <div className="nav-dock-bar">
                  <Link href="/" className="nav-brand"><span className="nav-mark" aria-hidden="true" />Automation Advisor</Link>
                  <nav aria-label="Main" className="hidden items-center gap-0.5 sm:flex">
                    <NavLinks />
                  </nav>
                  <details className="nav-menu sm:hidden">
                    <summary aria-label="Open navigation menu"><span aria-hidden="true">☰</span> Menu</summary>
                    <nav aria-label="Main" className="nav-menu-panel">
                      <NavLinks />
                    </nav>
                  </details>
                </div>
              </div>
            </LiquidNavDock>
          </div>
          <div className="container-page flex-1 pb-16 pt-6 sm:pt-10">{children}</div>
        </div>
      </body>
    </html>
  );
}
