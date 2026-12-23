"use client";

import Image from "next/image";
import Link from "next/link";
import { Menu, QrCode } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";

interface AppHeaderProps {
  title?: string;
  subtitle?: string | null;
  userName?: string | null;
  showGuestQr?: boolean;
  onGuestQrClick?: () => void;
  onMenuClick: () => void;
  href?: string;
  transparent?: boolean;
  opaque?: boolean;
}

export function AppHeader({
  title = "TabSmack",
  subtitle,
  userName,
  showGuestQr = false,
  onGuestQrClick,
  onMenuClick,
  href = "/",
  transparent = false,
  opaque = false,
}: AppHeaderProps) {
  const { t } = useLocale();
  const initial = userName?.trim().charAt(0).toUpperCase() || null;

  const brandBlock = (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D92D20]">
        <Image
          src="/logos/icon-small-white-on-coral.svg"
          alt="TabSmack"
          width={32}
          height={32}
          unoptimized
          className="h-5 w-5"
        />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-[16px] font-bold tracking-[-0.02em] leading-tight text-black dark:text-[#E4DFDB]">
          {title}
        </span>
        {subtitle && (
          <span className="truncate text-[12px] font-medium leading-tight text-black dark:text-[#E4DFDB]/60">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <header
      className={`sticky top-0 z-30 w-full transition-colors ${
        transparent
          ? "bg-transparent"
          : opaque
            ? "bg-[#f0ece9] dark:bg-[#110c0b] border-b border-black/[0.08] dark:border-white/[0.06]"
            : "bg-white/68 dark:bg-[#0E0A0A]/68 backdrop-blur-md border-b border-black/[0.08] dark:border-white/[0.10]"
      }`}
    >
      <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-4 pb-3 pt-[max(env(safe-area-inset-top),12px)]">
        {href ? (
          <Link href={href} className="min-w-0 active:scale-[0.98] transition-transform">
            {brandBlock}
          </Link>
        ) : (
          brandBlock
        )}

        <div className="flex shrink-0 items-center gap-2">
          {showGuestQr && onGuestQrClick && (
            <button
              type="button"
              onClick={onGuestQrClick}
              aria-label={t.table.guestQrBtn}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/15 dark:border-white/[0.12] text-black dark:text-[#E4DFDB]/85 hover:bg-black/[0.05] dark:hover:bg-white/[0.06] active:scale-[0.96] transition-all"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onMenuClick}
            aria-label={t.settings.menuAria}
            className="flex min-h-[36px] shrink-0 items-center gap-2.5 rounded-full pl-1.5 pr-0.5 py-0.5 text-black dark:text-[#E4DFDB] active:scale-[0.96] transition-transform"
          >
            <Menu className="h-5 w-5 text-black dark:text-[#E4DFDB]/80" aria-hidden="true" />
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black dark:bg-[#E4DFDB] text-[12px] font-bold text-white dark:text-[#110c0b]">
              {initial ?? "TS"}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
