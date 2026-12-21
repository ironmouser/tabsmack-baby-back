"use client";

import Image from "next/image";
import { useState } from "react";
import { findPersonaMetaById } from "@/lib/personas";

export type PersonaAvatarSize = "sm" | "md" | "lg";

const SIZE_CONFIG: Record<
  PersonaAvatarSize,
  { px: number; boxClass: string; fallbackIconClass: string }
> = {
  sm: { px: 28, boxClass: "h-7 w-7", fallbackIconClass: "h-3.5 w-auto" },
  md: { px: 36, boxClass: "h-9 w-9", fallbackIconClass: "h-4 w-auto" },
  lg: { px: 48, boxClass: "h-12 w-12", fallbackIconClass: "h-5 w-auto" },
};

export interface PersonaAvatarProps {
  personaId?: string | null;
  avatarUrl?: string | null;
  name?: string;
  size?: PersonaAvatarSize;
  className?: string;
}

/**
 * Circular persona avatar with edge-to-edge cropping (`scale-[1.24]`) so the
 * orange-red badge ring sits flush without a dark outer halo in light mode,
 * plus graceful fallback to the TabSmack mark.
 */
export function PersonaAvatar({
  personaId,
  avatarUrl,
  name,
  size = "md",
  className = "",
}: PersonaAvatarProps) {
  const meta = findPersonaMetaById(personaId);
  const resolvedUrl = avatarUrl ?? meta?.avatarUrl ?? null;
  const resolvedName = name ?? meta?.name ?? "TabSmack";
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const { px, boxClass, fallbackIconClass } = SIZE_CONFIG[size];

  const showImage = Boolean(resolvedUrl) && failedUrl !== resolvedUrl;

  if (!showImage || !resolvedUrl) {
    return (
      <span
        className={`flex ${boxClass} shrink-0 items-center justify-center rounded-full border border-[#EBE8E2] dark:border-white/[0.1] bg-white dark:bg-[#231313] ${className}`}
      >
        <Image
          src="/logos/icon-full-color.png"
          alt={resolvedName}
          width={436}
          height={412}
          className={fallbackIconClass}
        />
      </span>
    );
  }

  return (
    <span
      className={`relative block ${boxClass} shrink-0 overflow-hidden rounded-full bg-[#18181B] ring-1 ring-black/10 dark:ring-white/15 ${className}`}
    >
      <Image
        src={resolvedUrl}
        alt={resolvedName}
        width={px}
        height={px}
        loading="lazy"
        decoding="async"
        onError={() => setFailedUrl(resolvedUrl)}
        className="h-full w-full scale-[1.24] object-cover"
      />
    </span>
  );
}
