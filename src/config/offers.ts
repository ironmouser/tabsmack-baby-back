export type TicketSize = "small" | "medium" | "large";

export type OfferCategory = "rideshare" | "dining_rewards" | "cuisine_perk";

export interface ReceiptOfferContext {
  cuisine?: string | null;
  hasAlcohol?: boolean;
  ticketSize?: TicketSize | string | null;
  grandTotalCents?: number | null;
}

export interface ContextualOffer {
  id: string;
  category: OfferCategory;
  title: string;
  description: string;
  ctaLabel: string;
  href: string | null;
}

function resolveEnvUrl(
  serverVal: string | undefined,
  publicVal: string | undefined
): string | null {
  const trimmedServer = serverVal?.trim();
  if (trimmedServer) return trimmedServer;
  const trimmedPublic = publicVal?.trim();
  if (trimmedPublic) return trimmedPublic;
  return null;
}

function buildOffersCatalog(context: ReceiptOfferContext): {
  rideshare: ContextualOffer;
  diningRewards: ContextualOffer;
  cuisinePerk: ContextualOffer;
} {
  const totalFormatted =
    typeof context.grandTotalCents === "number" && context.grandTotalCents > 0
      ? `$${(context.grandTotalCents / 100).toFixed(2)}`
      : null;

  const cleanCuisine = context.cuisine?.trim() || null;

  return {
    rideshare: {
      id: "rideshare-home",
      category: "rideshare",
      title: "Drinks on the tab? Grab a ride home",
      description: "Skip driving tonight and split the ride back with your crew.",
      ctaLabel: "Claim Ride Offer",
      href: resolveEnvUrl(
        process.env.OFFER_RIDESHARE_URL,
        process.env.NEXT_PUBLIC_OFFER_RIDESHARE_URL
      ),
    },
    diningRewards: {
      id: "dining-cashback",
      category: "dining_rewards",
      title: totalFormatted
        ? `You just split a ${totalFormatted} tab. Get paid back next time.`
        : "Earn cashback & 4x rewards on restaurant tabs",
      description:
        "Unlock dining cashback and card rewards when you front the group check.",
      ctaLabel: "See Dining Rewards",
      href: resolveEnvUrl(
        process.env.OFFER_DINING_CARD_URL,
        process.env.NEXT_PUBLIC_OFFER_DINING_CARD_URL
      ),
    },
    cuisinePerk: {
      id: "cuisine-delivery-perk",
      category: "cuisine_perk",
      title: cleanCuisine
        ? `Love ${cleanCuisine}? Unlock local dining credit`
        : "Craving a rematch? Save on your next night out",
      description:
        "Get exclusive restaurant cashback or delivery perks on your next order.",
      ctaLabel: "View Dining Perks",
      href: resolveEnvUrl(
        process.env.OFFER_CUISINE_URL,
        process.env.NEXT_PUBLIC_OFFER_CUISINE_URL
      ),
    },
  };
}

/**
 * Selects contextually relevant dining, rideshare, or cuisine-matched offers.
 * Prioritizes exact OCR context matches and automatically falls back to any
 * configured live affiliate URL if a secondary slot is not yet populated.
 * Never returns uncategorized generic banners.
 */
export function selectContextualOffer(
  context: ReceiptOfferContext
): ContextualOffer {
  const { rideshare, diningRewards, cuisinePerk } = buildOffersCatalog(context);
  const isLargeTab =
    context.ticketSize === "large" ||
    (typeof context.grandTotalCents === "number" &&
      context.grandTotalCents >= 15000);

  let orderedCandidates: ContextualOffer[];

  if (context.hasAlcohol) {
    orderedCandidates = [rideshare, diningRewards, cuisinePerk];
  } else if (isLargeTab) {
    orderedCandidates = [diningRewards, cuisinePerk, rideshare];
  } else if (context.cuisine?.trim()) {
    orderedCandidates = [cuisinePerk, diningRewards, rideshare];
  } else {
    orderedCandidates = [diningRewards, cuisinePerk, rideshare];
  }

  const firstLiveOffer = orderedCandidates.find((offer) => Boolean(offer.href));
  return firstLiveOffer ?? orderedCandidates[0];
}
