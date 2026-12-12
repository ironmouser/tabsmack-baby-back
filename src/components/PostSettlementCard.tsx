"use client";

import { ArrowRight, Car, CreditCard } from "lucide-react";
import { toast } from "sonner";

interface PostSettlementCardProps {
  receiptId: number;
  grandTotalCents: number;
  isHostView: boolean;
}

export function PostSettlementCard({
  receiptId,
  grandTotalCents,
  isHostView,
}: PostSettlementCardProps) {
  const isHighTabOrHost = grandTotalCents >= 15000 || isHostView;
  const cardType = isHighTabOrHost ? "dining_rewards" : "rideshare";
  const totalFormatted = `$${(grandTotalCents / 100).toFixed(2)}`;

  const href = isHighTabOrHost
    ? process.env.NEXT_PUBLIC_OFFER_DINING_CARD_URL?.trim() || null
    : process.env.NEXT_PUBLIC_OFFER_RIDESHARE_URL?.trim() || null;

  function trackClick() {
    void fetch("/api/analytics/affiliate-click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ receiptId, cardType }),
    }).catch(() => {
      // Non-blocking analytics
    });
  }

  return (
    <section className="relative rounded-2xl bg-[#EFECE5] p-4 ring-1 ring-black/[0.06]">
      <span className="absolute top-3 right-3 rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#6B6860] ring-1 ring-black/[0.06]">
        Partner
      </span>

      <div className="flex items-start gap-3 pr-14">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#FF4D2E] ring-1 ring-black/[0.06]">
          {isHighTabOrHost ? (
            <CreditCard className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Car className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-bold leading-snug text-[#141416]">
            {isHighTabOrHost
              ? `You just split a ${totalFormatted} tab. Earn 4x points on dining next time.`
              : "Ready to head out? Grab a ride from here."}
          </p>
        </div>
      </div>

      <div className="mt-3">
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="sponsored noopener noreferrer"
            onClick={trackClick}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3.5 text-[12px] font-bold text-[#141416] ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform"
          >
            <span>
              {isHighTabOrHost ? "See Top Dining Cards" : "Open Uber / Lyft"}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        ) : (
          <button
            type="button"
            onClick={() => {
              trackClick();
              toast("Partner offer link coming soon");
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3.5 text-[12px] font-bold text-[#6B6860] ring-1 ring-black/[0.08] active:scale-[0.98] transition-transform"
          >
            <span>
              {isHighTabOrHost ? "See Top Dining Cards" : "Open Uber / Lyft"}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
}
