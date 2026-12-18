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
}

export function AppHeader({
  title = "TabSmack",
  subtitle,
  userName,
  showGuestQr = false,
  onGuestQrClick,
  onMenuClick,
  href,
  transparent = false,
}: AppHeaderProps) {
  const { t } = useLocale();
  const initial = userName?.trim().charAt(0).toUpperCase() || null;

  const brandBlock = (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#D92D20] shadow-xs">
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
        <span className="truncate text-[16px] font-extrabold tracking-[-0.02em] leading-tight text-[#18181B] dark:text-white">
          {title}
        </span>
        {subtitle && (
          <span className="truncate text-[11px] font-semibold uppercase tracking-[0.06em] leading-tight text-[#71717A] dark:text-[#A1A1AA]">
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
          : "bg-[#FAF9F6]/85 dark:bg-[#0A0A0C]/85 backdrop-blur-md border-b border-black/[0.05] dark:border-white/[0.06]"
      }`}
    >
      <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-4 pb-2.5 pt-[max(env(safe-area-inset-top),12px)]">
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
              className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-[#111111] text-white dark:bg-white dark:text-[#000000] px-3 text-[12px] font-bold shadow-xs active:scale-[0.98] transition-transform duration-150"
            >
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.table.guestQrBtn}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onMenuClick}
            aria-label={t.settings.menuAria}
            className="flex min-h-[36px] shrink-0 items-center gap-2 rounded-full bg-[#EFECE6]/90 dark:bg-[#18181F]/90 border border-[#EBE8E2] dark:border-white/[0.1] pl-3 pr-1.5 py-1 text-[12px] font-bold text-[#18181B] dark:text-white shadow-xs active:scale-[0.98] transition-transform"
          >
            <Menu className="h-4 w-4 text-[#18181B] dark:text-white/90" aria-hidden="true" />
            {userName && (
              <span className="max-w-[72px] truncate text-[12px] font-semibold">
                {userName.split(" ")[0]}
              </span>
            )}
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#F04E23] text-[11px] font-extrabold text-white">
              {initial ?? "TS"}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
