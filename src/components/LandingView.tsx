"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Camera, QrCode, Wallet } from "lucide-react";
import { LocaleToggle, useLocale } from "@/components/LocaleProvider";
import { LoginCard } from "@/components/LoginCard";
import { ReceiptScannerForm } from "@/components/ReceiptScannerForm";

interface LandingViewProps {
  isDev: boolean;
}

export function LandingView({ isDev }: LandingViewProps) {
  const [guestMode, setGuestMode] = useState(false);
  const { t } = useLocale();

  useEffect(() => {
    const nextTheme = guestMode ? "#ED5F4A" : "#ea4135";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", nextTheme);
    }
    return () => {
      const resetMeta = document.querySelector('meta[name="theme-color"]');
      if (resetMeta) {
        resetMeta.setAttribute("content", "#ED5F4A");
      }
    };
  }, [guestMode]);

  if (guestMode) {
    return (
      <div className="flex flex-col pb-8">
        <header className="sticky top-0 z-30 w-full bg-[#ED5F4A] text-white shadow-xs">
          <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-4 pb-2.5 pt-[max(env(safe-area-inset-top),10px)]">
            <div className="flex min-w-0 items-center gap-2">
              <Image
                src="/logos/icon-small-white-on-coral.svg"
                alt="TabSmack"
                width={96}
                height={96}
                unoptimized
                className="h-7 w-7 shrink-0"
              />
              <div className="flex min-w-0 flex-col">
                <span className="text-[12px] font-extrabold uppercase tracking-[0.08em] leading-tight text-white">
                  TABSMACK
                </span>
                <span className="truncate text-[11px] font-semibold uppercase tracking-[0.06em] leading-tight text-white/90">
                  {t.landing.guestBanner}
                </span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <LocaleToggle variant="coral" />
              <button
                type="button"
                onClick={() => setGuestMode(false)}
                className="flex min-h-[34px] shrink-0 items-center rounded-full bg-white px-3 text-[12px] font-bold text-[#141416] shadow-xs active:scale-[0.98] transition-transform duration-150"
              >
                {t.landing.signIn}
              </button>
            </div>
          </div>
        </header>
        <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-4">
          <ReceiptScannerForm />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 pb-8">
      {/* Sticky Editorial Hero Stage with Landing Background */}
      <header
        className="sticky top-0 z-30 w-full bg-[#ea4135] bg-cover bg-center text-white shadow-xs"
        style={{ backgroundImage: "url('/logos/landing-page-background.png')" }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/15"
        />
        <div className="relative z-10 mx-auto max-w-md px-4 pb-5 pt-[max(env(safe-area-inset-top),14px)]">
          <div className="flex items-center justify-between gap-3">
            <h1>
              <Image
                src="/logos/logo-default-white-on-coral.svg"
                alt="TabSmack"
                width={360}
                height={96}
                priority
                unoptimized
                className="h-10 w-auto"
              />
              <span className="sr-only">TabSmack</span>
            </h1>
            <LocaleToggle variant="coral" />
          </div>

          <div className="mt-4 flex flex-col items-center text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#141416] shadow-sm">
              <Image
                src="/logos/icon-full-color.png"
                alt=""
                width={436}
                height={412}
                className="h-3.5 w-auto"
              />
              {t.landing.tagline}
            </span>
            <p className="mt-2.5 text-sm font-medium text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.28)]">
              {t.landing.zeroLoginBadge}
            </p>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4">

      {/* 3-Step Value Strip */}
      <section className="flex flex-col gap-2.5">
        <h2 className="section-title px-0.5">{t.landing.howItWorksTitle}</h2>
        <div className="grid grid-cols-3 gap-2">
          <div className="elev-1 rounded-lg px-1.5 py-2.5 text-center">
            <Camera className="mx-auto h-4 w-4 text-[#FF4D2E]" aria-hidden="true" />
            <p className="mt-1.5 whitespace-nowrap text-[11.5px] font-bold tracking-[-0.015em] text-[#141416]">
              {t.landing.step1Title}
            </p>
            <p className="mt-0.5 text-[11px] leading-tight text-[#6B6860]">
              {t.landing.step1Desc}
            </p>
          </div>
          <div className="elev-1 rounded-lg px-1.5 py-2.5 text-center">
            <QrCode className="mx-auto h-4 w-4 text-[#FF4D2E]" aria-hidden="true" />
            <p className="mt-1.5 whitespace-nowrap text-[11.5px] font-bold tracking-[-0.015em] text-[#141416]">
              {t.landing.step2Title}
            </p>
            <p className="mt-0.5 text-[11px] leading-tight text-[#6B6860]">
              {t.landing.step2Desc}
            </p>
          </div>
          <div className="elev-1 rounded-lg px-1.5 py-2.5 text-center">
            <Wallet className="mx-auto h-4 w-4 text-[#FF4D2E]" aria-hidden="true" />
            <p className="mt-1.5 whitespace-nowrap text-[11.5px] font-bold tracking-[-0.015em] text-[#141416]">
              {t.landing.step3Title}
            </p>
            <p className="mt-0.5 text-[11px] leading-tight text-[#6B6860]">
              {t.landing.step3Desc}
            </p>
          </div>
        </div>
      </section>

      <div aria-hidden="true" className="section-band" />

      {/* Sign In Card (Uber-style Section Title + Tier 3 Focal Hero Card) */}
      <section className="flex flex-col gap-2.5">
        <h2 className="section-title px-0.5">{t.landing.getStartedTitle}</h2>
        <LoginCard isDev={isDev} embedded />
      </section>

      {/* Guest Fallback */}
      <div className="text-center">
        <button
          type="button"
          onClick={() => setGuestMode(true)}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 text-[13px] font-semibold text-[#6B6860] hover:text-[#141416] transition-colors"
        >
          <span>{t.landing.continueGuest}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Legal & FTC Affiliate Disclosure Footer */}
      <footer className="border-t border-black/[0.06] pt-3 text-center text-[11px] font-medium text-[#9C988F]">
        <Link href="/privacy" className="hover:text-[#6B6860] hover:underline">
          {t.common.privacy}
        </Link>
        {" • "}
        <Link href="/terms" className="hover:text-[#6B6860] hover:underline">
          {t.common.terms}
        </Link>
        {" • "}
        <Link
          href="/privacy#affiliate-disclosure"
          className="hover:text-[#6B6860] hover:underline"
        >
          {t.common.partnerDisclosure}
        </Link>
      </footer>
      </div>
    </div>
  );
}
