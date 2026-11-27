import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Robotics Marketplace" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="mx-auto max-w-5xl p-6 text-slate-900">{children}</body>
    </html>
  );
}
