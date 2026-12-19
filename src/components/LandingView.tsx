"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Camera, QrCode, Wallet } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { useLocale } from "@/components/LocaleProvider";
import { LoginCard } from "@/components/LoginCard";
import { ReceiptScannerForm } from "@/components/ReceiptScannerForm";
import { SettingsMenuDrawer } from "@/components/SettingsMenuDrawer";
import { useTheme } from "@/components/ThemeProvider";

interface LandingViewProps {
  isDev: boolean;
}

export function LandingView({ isDev }: LandingViewProps) {
  const [guestMode, setGuestMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { t } = useLocale();
  const { theme } = useTheme();

  const heroImageUrl =
    theme === "light"
      ? "/images/light-mode-background.png"
      : "/images/dark-mode-background.png";

  if (guestMode) {
    return (
      <div className="flex flex-col pb-8">
        <AppHeader
          title="TabSmack"
          subtitle={t.landing.guestBanner}
          onMenuClick={() => setSettingsOpen(true)}
        />
        <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-4">
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setGuestMode(false)}
              className="inline-flex min-h-[34px] items-center rounded-full bg-[#111111] dark:bg-white px-3.5 text-[12px] font-bold text-white dark:text-black shadow-xs active:scale-[0.98] transition-transform"
            >
              {t.landing.signIn}
            </button>
          </div>
          <ReceiptScannerForm />
        </div>
        <SettingsMenuDrawer
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col pb-10">
      <AppHeader
        title="TabSmack"
        onMenuClick={() => setSettingsOpen(true)}
      />

      {/* Immersive Hero Section with Photography Fading Smoothly into Canvas */}
      <section className="relative w-full overflow-hidden">
        <div
          aria-hidden="true"
          className="h-[310px] w-full bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: `url('${heroImageUrl}')` }}
        />
        {/* Top subtle vignette for header legibility + bottom gradient scrim into #0A0A0C / #FAF9F6 */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-black/15 to-[#FAF9F6] dark:to-[#0A0A0C]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#FAF9F6] via-[#FAF9F6]/85 to-transparent dark:from-[#0A0A0C] dark:via-[#0A0A0C]/85"
        />

        <div className="relative z-10 mx-auto -mt-24 max-w-md px-5 pb-3">
          <h1 className="text-[32px] font-extrabold leading-[1.08] tracking-[-0.03em] text-black [text-shadow:#ffffff_0px_0px_7px,#ffffff_0px_0px_20px] dark:text-white dark:[text-shadow:none]">
            <span className="block">{t.landing.heroHeadlinePrefix}</span>
            <span className="block">
              {t.landing.heroHeadlineAccent}
            </span>
          </h1>
          <p className="mt-2 text-[14px] font-medium text-[#52525B] dark:text-[#A1A1AA]">
            {t.landing.zeroLoginBadge}
          </p>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 pt-2">
        {/* Step Cards (How TabSmack works) */}
        <section className="flex flex-col gap-3.5">
          <h2 className="section-title px-1">{t.landing.howItWorksTitle}</h2>
          <div className="flex flex-col gap-2">
            {[
              {
                icon: Camera,
                title: t.landing.step1Title,
                desc: t.landing.step1Desc,
              },
              {
                icon: QrCode,
                title: t.landing.step2Title,
                desc: t.landing.step2Desc,
              },
              {
                icon: Wallet,
                title: t.landing.step3Title,
                desc: t.landing.step3Desc,
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className="elev-1 flex items-center gap-3 rounded-2xl px-1.5 py-1"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F04E23]/12 text-[#F04E23]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <p className="min-w-0 text-[13.5px] leading-snug text-[#18181B] dark:text-white">
                    <span className="font-bold tracking-[-0.01em]">
                      {step.title}
                    </span>
                    <span className="mx-1.5 text-[#71717A] dark:text-[#71717A]">
                      ·
                    </span>
                    <span className="text-[#71717A] dark:text-[#A1A1AA]">
                      {step.desc}
                    </span>
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* One-Click Login Card */}
        <section className="flex flex-col gap-2">
          <LoginCard isDev={isDev} embedded />
          <div className="text-center">
            <button
              type="button"
              onClick={() => setGuestMode(true)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-semibold text-[#71717A] dark:text-[#A1A1AA] hover:text-[#18181B] dark:hover:text-white transition-colors"
            >
              <span>{t.landing.continueGuest}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* Legal & FTC Affiliate Disclosure Footer */}
        <footer className="border-t border-black/[0.06] dark:border-white/[0.08] pt-3 text-center text-[11px] font-medium text-[#71717A] dark:text-[#A1A1AA]">
          <Link href="/privacy" className="hover:underline">
            {t.common.privacy}
          </Link>
          {" • "}
          <Link href="/terms" className="hover:underline">
            {t.common.terms}
          </Link>
          {" • "}
          <Link
            href="/privacy#affiliate-disclosure"
            className="hover:underline"
          >
            {t.common.partnerDisclosure}
          </Link>
        </footer>
      </div>

      <SettingsMenuDrawer
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
      />
    </div>
  );
}
