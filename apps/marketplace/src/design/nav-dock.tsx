"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * Floating navigation dock. Only owns the visual "scrolled" state (data attribute, no re-render);
 * links and actions are passed in unchanged by the layout.
 */
export function LiquidNavDock({ children, label = "Main" }: { children: ReactNode; label?: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => el.toggleAttribute("data-scrolled", window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header ref={ref} className="nav-dock" aria-label={label}>
      {children}
    </header>
  );
}
