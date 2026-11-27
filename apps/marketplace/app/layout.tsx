import type { Metadata } from "next";
import Link from "next/link";
import { t } from "../src/i18n";
import "./globals.css";

export const metadata: Metadata = { title: "Robotics Marketplace", description: "Independent industrial automation discovery, comparison and procurement platform." };

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";

export default function Layout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  const link = "rounded px-2 py-1 hover:bg-white/10";
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900">
        <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-900 text-slate-100">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-6 py-2.5 text-sm">
            <Link href="/" className="text-base font-semibold tracking-tight">Robotics Marketplace</Link>
            <nav className="flex flex-wrap items-center gap-1">
              <Link href="/explore" className={link}>{t("nav.explore")}</Link>
              <Link href="/applications" className={link}>{t("nav.applications")}</Link>
              <Link href="/compare" className={link}>{t("nav.compare")}</Link>
              <a href={`${webUrl}/automate`} className={link}>{t("nav.findSolution")}</a>
              <Link href="/rfq" className={link}>{t("nav.quotations")}</Link>
              <Link href="/suppliers" className={link}>{t("nav.suppliers")}</Link>
              <a href={webUrl} className="ml-2 rounded border border-white/20 px-2 py-1 text-xs hover:bg-white/10">Platform home</a>
            </nav>
          </div>
        </header>
        <div className="mx-auto max-w-7xl px-6 py-6">{children}</div>
        {modal}
        <footer className="mx-auto max-w-7xl px-6 pb-10 text-xs text-slate-500">{t("footer.disclaimer")}</footer>
      </body>
    </html>
  );
}
