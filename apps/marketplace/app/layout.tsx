import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = { title: "Robotics Marketplace" };

const webUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";

export default function Layout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900">
        <header className="border-b border-slate-800 bg-slate-900 text-slate-100">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3 text-sm">
            <Link href="/" className="text-base font-semibold tracking-tight">Robotics Marketplace</Link>
            <nav className="flex items-center gap-5">
              <Link href="/" className="hover:text-white">Catalogue</Link>
              <a href={webUrl} className="hover:text-white">Platform home</a>
              <a href={`${webUrl}/assess`} className="rounded bg-white/10 px-3 py-1 hover:bg-white/20">Start assessment</a>
            </nav>
          </div>
        </header>
        <div className="mx-auto max-w-7xl px-6 py-6">{children}</div>
        {modal}
        <footer className="mx-auto max-w-7xl px-6 pb-10 text-xs text-slate-500">
          Specifications are transcribed from public manufacturer material and pending verification. All prices, offers, integration partners and cell packages are illustrative demonstration data, not supplier offers.
        </footer>
      </body>
    </html>
  );
}
