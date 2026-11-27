import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Robot investment underwriting", description: "Find the right robot and the right business model for your process, budget and risk." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="mx-auto max-w-4xl p-6 text-slate-900">{children}</body>
    </html>
  );
}
