"use client";

import React from "react";

export type StageBackdropVariant = "bokeh" | "brick" | "mic";

const VARIANT_IMAGES: Record<
  StageBackdropVariant,
  { dark: string; light: string; darkOpacity: string; lightOpacity: string }
> = {
  bokeh: {
    dark: "/images/backgrounds/bg-bokeh-dark.jpg",
    light: "/images/backgrounds/bg-bokeh-light.jpg",
    darkOpacity: "opacity-[0.88]",
    lightOpacity: "opacity-[0.80]",
  },
  brick: {
    dark: "/images/backgrounds/bg-brick-dark.jpg",
    light: "/images/backgrounds/bg-brick-light.jpg",
    darkOpacity: "opacity-[0.82]",
    lightOpacity: "opacity-[0.72]",
  },
  mic: {
    dark: "/images/backgrounds/bg-mic-dark.jpg",
    light: "/images/backgrounds/bg-mic-light.jpg",
    darkOpacity: "opacity-[0.90]",
    lightOpacity: "opacity-[0.82]",
  },
};

/**
 * Fixed, non-scrolling, theme-aware atmospheric backdrop layer.
 * Stays behind all content (z-0, pointer-events-none) and swaps cleanly
 * between bokeh, brick, and mic variants without re-mounting unnecessarily.
 */
export function StageBackdrop({
  variant,
  contained = false,
}: {
  variant: StageBackdropVariant | null;
  contained?: boolean;
}) {
  if (!variant) return null;

  const cfg = VARIANT_IMAGES[variant];
  const posClass = contained ? "absolute inset-0" : "fixed inset-0";

  return (
    <div
      aria-hidden="true"
      className={`${posClass} pointer-events-none z-0 overflow-hidden bg-[#F8F7F5] dark:bg-[#0A0A0A]`}
    >
      {/* Light mode background */}
      <div
        className={`absolute inset-0 bg-cover bg-center bg-no-repeat transition-opacity duration-300 dark:hidden ${cfg.lightOpacity}`}
        style={{ backgroundImage: `url("${cfg.light}")` }}
      />
      {/* Dark mode background */}
      <div
        className={`absolute inset-0 hidden bg-cover bg-center bg-no-repeat transition-opacity duration-300 dark:block ${cfg.darkOpacity}`}
        style={{ backgroundImage: `url("${cfg.dark}")` }}
      />

      {/* Light mode soft scrim */}
      <div
        className="absolute inset-0 dark:hidden"
        style={{
          background:
            "linear-gradient(to bottom, rgba(248, 247, 245, 0.18) 0%, rgba(248, 247, 245, 0.34) 100%)",
        }}
      />
      {/* Dark mode subtle vignette scrim */}
      <div
        className="absolute inset-0 hidden dark:block"
        style={{
          background:
            "linear-gradient(to bottom, rgba(10, 10, 10, 0.12) 0%, rgba(10, 10, 10, 0.25) 55%, rgba(10, 10, 10, 0.50) 100%)",
        }}
      />
    </div>
  );
}
