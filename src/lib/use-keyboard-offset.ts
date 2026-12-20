"use client";

import { useEffect, useState } from "react";

export interface VisualViewportMetrics {
  /** Exact visible viewport height in px (null before mount/measurement). */
  viewportHeight: number | null;
  /** True when a software keyboard is likely open (visualViewport shrunk >80px). */
  isKeyboardOpen: boolean;
}

/**
 * Tracks window.visualViewport.height so the mobile app shell can size itself
 * to the exact visible area above the iOS/Android software keyboard and keep
 * window.scrollY at 0 (preventing iOS Safari's fixed-element float/scroll bug).
 */
export function useVisualViewportHeight(): VisualViewportMetrics {
  const [metrics, setMetrics] = useState<VisualViewportMetrics>({
    viewportHeight: null,
    isKeyboardOpen: false,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    const vv = window.visualViewport;
    let rafId = 0;

    const update = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const nextHeight = vv ? Math.round(vv.height) : window.innerHeight;
        const isKeyboardOpen =
          vv != null && window.innerHeight - vv.height > 80;

        // Prevent iOS Safari from panning the layout viewport when focusing inputs
        if (isKeyboardOpen && (window.scrollY !== 0 || (vv && vv.offsetTop !== 0))) {
          window.scrollTo(0, 0);
        }

        setMetrics((prev) => {
          if (
            prev.viewportHeight === nextHeight &&
            prev.isKeyboardOpen === isKeyboardOpen
          ) {
            return prev;
          }
          return { viewportHeight: nextHeight, isKeyboardOpen };
        });
      });
    };

    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return metrics;
}
