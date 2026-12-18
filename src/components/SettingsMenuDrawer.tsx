"use client";

import { ChevronRight, Globe, LogOut, Moon, Sun, Wallet } from "lucide-react";
import { useLocale } from "@/components/LocaleProvider";
import { useTheme } from "@/components/ThemeProvider";
import type { PaymentHandlesValue } from "@/components/PaymentHandlesDrawer";
import { signOut } from "@/lib/auth-client";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

interface SettingsMenuDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userName?: string | null;
  handles?: PaymentHandlesValue | null;
  onOpenHandles?: () => void;
  isAuthenticated?: boolean;
}

function getActiveHandleLabel(
  handles: PaymentHandlesValue | null | undefined,
  fallback: string
): string {
  if (!handles) return fallback;
  if (handles.cashappHandle) {
    return handles.cashappHandle.startsWith("$")
      ? handles.cashappHandle
      : `$${handles.cashappHandle}`;
  }
  if (handles.venmoHandle) {
    return handles.venmoHandle.startsWith("@")
      ? handles.venmoHandle
      : `@${handles.venmoHandle}`;
  }
  if (handles.zelleContact) {
    return handles.zelleContact;
  }
  return fallback;
}

export function SettingsMenuDrawer({
  open,
  onOpenChange,
  userName,
  handles,
  onOpenHandles,
  isAuthenticated = false,
}: SettingsMenuDrawerProps) {
  const { theme, setTheme } = useTheme();
  const { locale, setLocale, t } = useLocale();

  const activeHandleLabel = getActiveHandleLabel(
    handles,
    t.settings.noHandlesSet
  );

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="bg-white/95 dark:bg-[#161921] backdrop-blur-md">
        <DrawerHeader className="shrink-0 text-left">
          <DrawerTitle className="text-[18px] font-extrabold tracking-[-0.02em] text-[#18181B] dark:text-[#E4DFDB]">
            {userName ? `${userName} · ${t.settings.title}` : t.settings.title}
          </DrawerTitle>
          <DrawerDescription className="text-[13px] text-[#71717A] dark:text-[#E4DFDB]/60">
            {t.settings.subtitle}
          </DrawerDescription>
        </DrawerHeader>

        <div
          data-vaul-no-drag=""
          className="flex flex-col gap-4 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          {/* 1. Appearance: Segmented Control [ Dark | Light ] */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#A1A1AA]">
              {t.settings.appearanceLabel}
            </span>
            <div
              role="group"
              aria-label={t.settings.appearanceLabel}
              className="grid grid-cols-2 gap-1 rounded-2xl bg-[#EFECE6] p-1 dark:bg-[#18181F] border border-[#EBE8E2] dark:border-white/[0.08]"
            >
              <button
                type="button"
                onClick={() => setTheme("dark")}
                aria-pressed={theme === "dark"}
                className={`flex min-h-[40px] items-center justify-center gap-2 rounded-xl text-[13px] font-bold transition-all active:scale-[0.98] ${
                  theme === "dark"
                    ? "bg-[#111111] text-white dark:bg-white dark:text-black shadow-xs"
                    : "text-[#71717A] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white"
                }`}
              >
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.settings.darkOption}</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme("light")}
                aria-pressed={theme === "light"}
                className={`flex min-h-[40px] items-center justify-center gap-2 rounded-xl text-[13px] font-bold transition-all active:scale-[0.98] ${
                  theme === "light"
                    ? "bg-[#111111] text-white dark:bg-white dark:text-black shadow-xs"
                    : "text-[#71717A] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white"
                }`}
              >
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.settings.lightOption}</span>
              </button>
            </div>
          </div>

          {/* 2. Language: Segmented Control [ English | Español ] */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#A1A1AA]">
              {t.settings.languageLabel}
            </span>
            <div
              role="group"
              aria-label={t.settings.languageLabel}
              className="grid grid-cols-2 gap-1 rounded-2xl bg-[#EFECE6] p-1 dark:bg-[#18181F] border border-[#EBE8E2] dark:border-white/[0.08]"
            >
              {(
                [
                  { code: "en", label: t.settings.englishOption },
                  { code: "es", label: t.settings.spanishOption },
                ] as const
              ).map((opt) => {
                const active = locale === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setLocale(opt.code)}
                    aria-pressed={active}
                    className={`flex min-h-[40px] items-center justify-center gap-2 rounded-xl text-[13px] font-bold transition-all active:scale-[0.98] ${
                      active
                        ? "bg-[#111111] text-white dark:bg-white dark:text-black shadow-xs"
                        : "text-[#71717A] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white"
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Payment Handles */}
          {isAuthenticated && onOpenHandles && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#A1A1AA]">
                {t.settings.paymentHandlesLabel}
              </span>
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onOpenHandles();
                }}
                className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-2xl bg-[#FAF9F6] dark:bg-[#18181F] px-3.5 py-2.5 text-left border border-[#EBE8E2] dark:border-white/[0.08] active:scale-[0.99] transition-transform"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F04E23]/15 text-[#F04E23]">
                    <Wallet className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-bold text-[#18181B] dark:text-white">
                      {activeHandleLabel}
                    </p>
                    <p className="truncate text-[12px] text-[#71717A] dark:text-[#A1A1AA]">
                      {t.settings.manageHandlesHint}
                    </p>
                  </div>
                </div>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-[#71717A] dark:text-[#A1A1AA]"
                  aria-hidden="true"
                />
              </button>
            </div>
          )}

          {/* 4. Account Actions */}
          {isAuthenticated && (
            <div className="flex flex-col gap-1.5 pt-1">
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#A1A1AA]">
                {t.settings.accountActionsLabel}
              </span>
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  void signOut();
                }}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#EF4444]/10 px-4 text-[13px] font-bold text-[#EF4444] border border-[#EF4444]/20 hover:bg-[#EF4444]/15 active:scale-[0.98] transition-all"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>{t.settings.logOutSwitchBtn}</span>
              </button>
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
