import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = { title: "Automation Advisor", description: "Find out what to automate, with which robot, on which business model, or why not yet." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <header className="bg-ink text-white print:hidden">
          <nav className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 text-sm">
            <Link href="/" className="flex items-center gap-2 font-semibold"><span className="size-2.5 rounded-sm bg-signal" />Automation Advisor</Link>
            <div className="flex gap-5 text-white/70">
              <a href="/marketplace" className="hover:text-white">Marketplace</a>
              <Link href="/automate" className="hover:text-white">Help me automate</Link>
            </div>
          </nav>
        </header>
        <div className="mx-auto max-w-6xl px-4 py-8">{children}</div>
      </body>
    </html>
  );
}
