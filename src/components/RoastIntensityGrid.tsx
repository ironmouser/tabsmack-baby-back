"use client";

import React from "react";
import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { FlameBadge } from "@/components/ReceiptPrimitives";

export interface SmackLevelOption {
  level: number;
  label: string;
  vibe: string;
}

const INTENSITY_ICONS: Record<number, { dark: string; light: string }> = {
  1: {
    dark: "/images/tabsmack-ui-icons/dark/intensity-mild-dark.png",
    light: "/images/tabsmack-ui-icons/light/intensity-mild-light.png",
  },
  2: {
    dark: "/images/tabsmack-ui-icons/dark/intensity-spicy-dark.png",
    light: "/images/tabsmack-ui-icons/light/intensity-spicy-light.png",
  },
  3: {
    dark: "/images/tabsmack-ui-icons/dark/intensity-mic-vintage-dark.png",
    light: "/images/tabsmack-ui-icons/light/intensity-mic-vintage-light.png",
  },
  4: {
    dark: "/images/tabsmack-ui-icons/dark/intensity-unhinged-dark.png",
    light: "/images/tabsmack-ui-icons/light/intensity-unhinged-light.png",
  },
};

export function RoastIntensityGrid({
  levels,
  value,
  onChange,
  disabled = false,
  label,
}: {
  levels: readonly SmackLevelOption[];
  value: number;
  onChange: (level: number) => void;
  disabled?: boolean;
  label: string;
}) {
  const active = levels.find((item) => item.level === value) ?? levels[0];

  return (
    <section>
      <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-white/60">
        {label}
      </span>

      <div
        role="radiogroup"
        aria-label={label}
        className="mt-2.5 grid grid-cols-4 gap-2"
      >
        {levels.map((item) => {
          const isSelected = value === item.level;
          const icon = INTENSITY_ICONS[item.level] ?? INTENSITY_ICONS[1];
          return (
            <button
              key={item.level}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={disabled}
              onClick={() => onChange(item.level)}
              className={`relative flex min-h-[82px] flex-col items-center justify-center gap-1.5 rounded-xl px-1.5 py-2 transition-all duration-150 active:scale-[0.97] disabled:opacity-60 ${
                isSelected
                  ? "selected-flame-glow border-2 border-[#FF4D1C] bg-[#FF4D1C]/10 dark:bg-[#FF4D1C]/15"
                  : "border border-dashed border-black/15 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.03] hover:border-black/30 dark:hover:border-white/30"
              }`}
            >
              {isSelected && <FlameBadge />}
              <Image
                src={icon.light}
                alt=""
                width={36}
                height={36}
                aria-hidden="true"
                className="h-9 w-9 object-contain dark:hidden"
              />
              <Image
                src={icon.dark}
                alt=""
                width={36}
                height={36}
                aria-hidden="true"
                className="hidden h-9 w-9 object-contain dark:block"
              />
              <span
                className={`font-mono text-[11px] font-bold tracking-tight ${
                  isSelected
                    ? "text-[#FF4D1C]"
                    : "text-[#18181B] dark:text-[#E4DFDB]"
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>

      {active && (
        <div className="mt-2.5 min-h-[24px] text-center">
          <AnimatePresence mode="wait">
            <motion.p
              key={active.level}
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.16 }}
              className="font-mono text-[11.5px] leading-snug text-[#71717A] dark:text-white/65"
            >
              {active.vibe}
            </motion.p>
          </AnimatePresence>
        </div>
      )}
    </section>
  );
}
