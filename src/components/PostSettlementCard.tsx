"use client";

import Link from "next/link";
import { ArrowRight, Car, CreditCard, Utensils } from "lucide-react";
import { toast } from "sonner";
import { useLocale } from "@/components/LocaleProvider";
import type { ContextualOffer } from "@/config/offers";

interface PostSettlementCardProps {
  receiptId: number;
  offer: ContextualOffer;
}

export function PostSettlementCard({
  receiptId,
  offer,
}: PostSettlementCardProps) {
  const { t } = useLocale();

  function trackClick() {
    void fetch("/api/analytics/affiliate-click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ receiptId, cardType: offer.category }),
    }).catch(() => {
      // Non-blocking analytics
    });
  }

  const Icon =
    offer.category === "rideshare"
      ? Car
      : offer.category === "cuisine_perk"
        ? Utensils
        : CreditCard;

  return (
    <section className="surface-recessed relative rounded-2xl p-4">
      <span className="absolute top-3 right-3 rounded-full bg-white/85 dark:bg-white/[0.1] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#71717A] dark:text-[#E4DFDB]/80 ring-1 ring-black/[0.06] dark:ring-white/[0.12]">
        {t.common.partnerOffer}
      </span>

      <div className="flex items-start gap-3 pr-24">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white dark:bg-white/[0.08] text-[#F04E23] ring-1 ring-black/[0.06] dark:ring-white/[0.1]">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-bold leading-snug text-[#18181B] dark:text-white">
            {offer.title}
          </p>
          <p className="mt-0.5 text-[12px] leading-snug text-[#71717A] dark:text-[#E4DFDB]/75">
            {offer.description}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {offer.href ? (
          <a
            href={offer.href}
            target="_blank"
            rel="sponsored noopener noreferrer"
            onClick={trackClick}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white dark:bg-white/[0.1] px-4 text-[12px] font-bold text-[#18181B] dark:text-white shadow-[0_1px_4px_rgba(0,0,0,0.03)] ring-1 ring-black/[0.08] dark:ring-white/[0.14] active:scale-[0.98] transition-transform duration-150"
          >
            <span>{offer.ctaLabel}</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#F04E23]" aria-hidden="true" />
          </a>
        ) : (
          <button
            type="button"
            onClick={() => {
              trackClick();
              toast(t.common.partnerComingSoon);
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white dark:bg-white/[0.08] px-4 text-[12px] font-bold text-[#71717A] dark:text-[#E4DFDB]/80 ring-1 ring-black/[0.08] dark:ring-white/[0.12] active:scale-[0.98] transition-transform duration-150"
          >
            <span>{offer.ctaLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        <Link
          href="/privacy#affiliate-disclosure"
          className="text-[11px] font-medium text-[#71717A] dark:text-[#E4DFDB]/65 underline-offset-2 hover:underline"
        >
          {t.common.sponsoredDisclosure}
        </Link>
      </div>
    </section>
  );
}
