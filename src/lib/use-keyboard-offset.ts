"use client";

import { useEffect, useState } from "react";

/**
 * Tracks the height (in px) occluded by the mobile software keyboard
 * using window.visualViewport so fixed bottom composers stay docked
 * directly above the keyboard on iOS Safari and Android Chrome.
 */
export function useKeyboardOffset(active: boolean): number {
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (!active || typeof window === "undefined") {
      setOffset(0);
      return;
    }

    const vv = window.visualViewport;
    if (!vv) {
      setOffset(0);
      return;
    }

    const update = () => {
      const keyboardHeight = Math.max(
        0,
        window.innerHeight - vv.height - vv.offsetTop
      );
      setOffset(keyboardHeight > 20 ? Math.round(keyboardHeight) : 0);
    };

    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [active]);

  return offset;
}
