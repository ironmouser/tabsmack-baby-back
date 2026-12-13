"use client";

import { useState } from "react";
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

  if (guestMode) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#EFECE5] px-3.5 py-2 text-[13px] text-[#6B6860]">
          <div className="flex min-w-0 items-center gap-2">
            <Image
              src="/logos/icon-small-single-color.png"
              alt="TabSmack"
              width={436}
              height={412}
              className="h-4 w-auto shrink-0"
            />
            <span className="truncate">{t.landing.guestBanner}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <LocaleToggle />
            <button
              type="button"
              onClick={() => setGuestMode(false)}
              className="font-semibold text-[#FF4D2E] hover:underline"
            >
              {t.landing.signIn}
            </button>
          </div>
        </div>
        <ReceiptScannerForm />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 pb-8">
      {/* Editorial Hero */}
      <header>
        <div className="flex items-center justify-between gap-3 px-0.5">
          <h1>
            <Image
              src="/logos/logo-default-full-color.png"
              alt="TabSmack"
              width={1908}
              height={868}
              priority
              className="h-[50px] w-auto"
            />
            <span className="sr-only">TabSmack</span>
          </h1>
          <LocaleToggle />
        </div>

        <div className="mt-4 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#141416] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#F7F6F2]">
            <Image
              src="/logos/icon-full-color.png"
              alt=""
              width={436}
              height={412}
              className="h-3.5 w-auto"
            />
            {t.landing.tagline}
          </span>
          <p className="mt-2.5 text-sm font-medium text-[#6B6860]">
            {t.landing.zeroLoginBadge}
          </p>
        </div>
      </header>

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
  );
}
