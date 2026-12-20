"use client";

import { useEffect, useState } from "react";

export interface VisualViewportMetrics {
  /** Exact visible viewport height in px (null before mount/measurement). */
  viewportHeight: number | null;
  /** Exact visual viewport top offset in px (0 when layout & visual viewports align). */
  viewportTop: number;
  /** True when a software keyboard is likely open (visualViewport shrunk >80px). */
  isKeyboardOpen: boolean;
}

/**
 * Tracks window.visualViewport.height and offsetTop so the mobile app shell
 * stays pinned to the exact visible rectangle above the iOS/Android software
 * keyboard, even during the keyboard open animation.
 */
export function useVisualViewportHeight(lockBody = false): VisualViewportMetrics {
  const [metrics, setMetrics] = useState<VisualViewportMetrics>({
    viewportHeight: null,
    viewportTop: 0,
    isKeyboardOpen: false,
  });

  useEffect(() => {
    if (typeof window === "undefined") return;

    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlHeight = html.style.height;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyHeight = body.style.height;

    if (lockBody) {
      html.style.overflow = "hidden";
      html.style.height = "100%";
      body.style.overflow = "hidden";
      body.style.height = "100%";
    }

    const vv = window.visualViewport;
    let rafId = 0;
    const timers: number[] = [];

    const measure = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const nextHeight = vv ? Math.round(vv.height) : window.innerHeight;
        const nextTop = vv ? Math.round(vv.offsetTop) : 0;
        const isKeyboardOpen =
          vv != null && window.innerHeight - vv.height > 80;

        setMetrics((prev) => {
          if (
            prev.viewportHeight === nextHeight &&
            prev.viewportTop === nextTop &&
            prev.isKeyboardOpen === isKeyboardOpen
          ) {
            return prev;
          }
          return {
            viewportHeight: nextHeight,
            viewportTop: nextTop,
            isKeyboardOpen,
          };
        });
      });
    };

    const measureWithSettle = () => {
      measure();
      for (const delay of [60, 180, 350, 500]) {
        timers.push(window.setTimeout(measure, delay));
      }
    };

    measure();
    vv?.addEventListener("resize", measure);
    vv?.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    window.addEventListener("focusin", measureWithSettle);
    window.addEventListener("focusout", measureWithSettle);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      for (const id of timers) window.clearTimeout(id);
      vv?.removeEventListener("resize", measure);
      vv?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      window.removeEventListener("focusin", measureWithSettle);
      window.removeEventListener("focusout", measureWithSettle);

      if (lockBody) {
        html.style.overflow = prevHtmlOverflow;
        html.style.height = prevHtmlHeight;
        body.style.overflow = prevBodyOverflow;
        body.style.height = prevBodyHeight;
      }
    };
  }, [lockBody]);

  return metrics;
}
