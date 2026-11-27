import { useCallback, useState } from "react";

/** Width of an element, tracked so charts redraw at their real size. */
export function useWidth() {
  // Start narrow: a chart wider than its container would stretch it and never shrink back.
  const [width, setWidth] = useState(280);
  const ref = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.max(280, entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}
