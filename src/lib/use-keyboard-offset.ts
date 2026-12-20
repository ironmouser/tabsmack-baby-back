"use client";

import { useEffect, useState } from "react";

export interface KeyboardViewportState {
  /** Height (in px) occluded below the visual viewport (0 when keyboard closed). */
  keyboardOffset: number;
  /** True when a software keyboard is likely open (>80px occluded). */
  isKeyboardOpen: boolean;
}

/**
 * Tracks the height (in px) occluded by the mobile software keyboard
 * using window.visualViewport + window.scroll so fixed bottom composers
 * stay glued directly above the keyboard on iOS Safari and Android Chrome
 * even while the user scrolls the feed behind them.
 */
export function useKeyboardOffset(active: boolean): KeyboardViewportState {
  const [state, setState] = useState<KeyboardViewportState>({
    keyboardOffset: 0,
    isKeyboardOpen: false,
  });

  useEffect(() => {
    if (!active || typeof window === "undefined") {
      setState({ keyboardOffset: 0, isKeyboardOpen: false });
      return;
    }

    const vv = window.visualViewport;
    if (!vv) {
      setState({ keyboardOffset: 0, isKeyboardOpen: false });
      return;
    }

    let rafId = 0;
    const update = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const occluded = Math.max(
          0,
          window.innerHeight - vv.height - vv.offsetTop
        );
        const keyboardOffset = occluded > 20 ? Math.round(occluded) : 0;
        setState((prev) => {
          const isKeyboardOpen = keyboardOffset > 80;
          if (
            prev.keyboardOffset === keyboardOffset &&
            prev.isKeyboardOpen === isKeyboardOpen
          ) {
            return prev;
          }
          return { keyboardOffset, isKeyboardOpen };
        });
      });
    };

    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      window.removeEventListener("scroll", update);
    };
  }, [active]);

  return state;
}
