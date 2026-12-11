export type TicketSize = "small" | "medium" | "large";

export interface ReceiptOfferContext {
  cuisine?: string | null;
  hasAlcohol?: boolean;
  ticketSize?: TicketSize | string | null;
}

export interface ContextualOffer {
  id: string;
  category: "rideshare" | "dining_rewards" | "cuisine_perk";
  title: string;
  description: string;
  ctaLabel: string;
  href: string | null;
}

const OFFERS_CATALOG: ContextualOffer[] = [
  {
    id: "rideshare-home",
    category: "rideshare",
    title: "Skip the walk — grab a ride home",
    description: "Split the ride back with your table crew in two taps.",
    ctaLabel: "Open Rideshare",
    href: process.env.NEXT_PUBLIC_OFFER_RIDESHARE_URL?.trim() || null,
  },
  {
    id: "dining-cashback",
    category: "dining_rewards",
    title: "Earn 4x points on restaurant tabs",
    description: "Stop fronting the whole group check for zero rewards.",
    ctaLabel: "Compare Dining Cards",
    href: process.env.NEXT_PUBLIC_OFFER_DINING_CARD_URL?.trim() || null,
  },
  {
    id: "cuisine-delivery-perk",
    category: "cuisine_perk",
    title: "Craving a rematch tomorrow?",
    description: "Save on your next local dining or takeout order.",
    ctaLabel: "View Dining Perks",
    href: process.env.NEXT_PUBLIC_OFFER_CUISINE_URL?.trim() || null,
  },
];

/**
 * Selects contextually relevant dining, rideshare, or cuisine-matched offers.
 * Never returns uncategorized generic banners.
 */
export function selectContextualOffer(
  context: ReceiptOfferContext
): ContextualOffer {
  if (context.hasAlcohol) {
    return OFFERS_CATALOG[0];
  }

  if (context.ticketSize === "large") {
    return OFFERS_CATALOG[1];
  }

  if (context.cuisine) {
    return {
      ...OFFERS_CATALOG[2],
      title: `Love ${context.cuisine}? Get dining perks`,
    };
  }

  return OFFERS_CATALOG[1];
}
