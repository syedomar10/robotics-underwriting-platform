"use client";
/** Quick-view window: overlays the catalogue; Esc, backdrop click or the close button return to it. */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function ProductModal({ fullPageHref, children }: { fullPageHref: string; children: React.ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") router.back(); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [router]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/60 p-3 sm:p-8" onClick={() => router.back()}>
      <div role="dialog" aria-modal="true" className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-slate-50 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-2.5 text-sm">
          <span className="text-slate-500">Product quick view</span>
          <div className="flex items-center gap-4">
            <Link href={fullPageHref} target="_blank" className="underline">Open in new tab</Link>
            <button type="button" onClick={() => router.back()} className="rounded border border-slate-300 px-3 py-1 hover:bg-slate-100" aria-label="Close">Close ✕</button>
          </div>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}
