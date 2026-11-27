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
    <div className="motion-fade fixed inset-0 z-[var(--z-modal)] flex items-start justify-center bg-[rgba(4,5,8,0.72)] p-3 backdrop-blur-sm sm:p-8" onClick={() => router.back()}>
      <div role="dialog" aria-modal="true" aria-label="Product quick view" className="motion-dialog surface-glass-dense radius-panel flex max-h-full w-full max-w-6xl flex-col overflow-hidden bg-canvas" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-5 py-2.5 text-sm">
          <span className="type-eyebrow">Product quick view</span>
          <div className="flex items-center gap-2">
            <Link href={fullPageHref} target="_blank" className="btn btn-ghost btn-sm">Open in new tab</Link>
            <button type="button" onClick={() => router.back()} className="btn btn-secondary btn-sm" aria-label="Close">Close ✕</button>
          </div>
        </div>
        <div className="overflow-y-auto p-4 [--sticky-offset:0.25rem] sm:p-6 [scrollbar-width:thin]">{children}</div>
      </div>
    </div>
  );
}
