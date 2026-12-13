import type { AppLocale } from "@/lib/i18n";

export type TicketSize = "small" | "medium" | "large";

export type OfferCategory = "rideshare" | "dining_rewards" | "cuisine_perk";

export interface ReceiptOfferContext {
  cuisine?: string | null;
  hasAlcohol?: boolean;
  ticketSize?: TicketSize | string | null;
  grandTotalCents?: number | null;
  locale?: AppLocale;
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
  const isEs = context.locale === "es";
  const totalFormatted =
    typeof context.grandTotalCents === "number" && context.grandTotalCents > 0
      ? `$${(context.grandTotalCents / 100).toFixed(2)}`
      : null;

  const cleanCuisine = context.cuisine?.trim() || null;

  return {
    rideshare: {
      id: "rideshare-home",
      category: "rideshare",
      title: isEs
        ? "¿Hubo tragos en la mesa? Pide un viaje seguro"
        : "Drinks on the tab? Grab a ride home",
      description: isEs
        ? "Evita manejar esta noche y divide el regreso con tu grupo."
        : "Skip driving tonight and split the ride back with your crew.",
      ctaLabel: isEs ? "Ver Oferta de Viaje" : "Claim Ride Offer",
      href: resolveEnvUrl(
        process.env.OFFER_RIDESHARE_URL,
        process.env.NEXT_PUBLIC_OFFER_RIDESHARE_URL
      ),
    },
    diningRewards: {
      id: "dining-cashback",
      category: "dining_rewards",
      title: isEs
        ? totalFormatted
          ? `Acabas de dividir ${totalFormatted}. Gana recompensas la próxima.`
          : "Gana cashback y 4x puntos en restaurantes"
        : totalFormatted
          ? `You just split a ${totalFormatted} tab. Get paid back next time.`
          : "Earn cashback & 4x rewards on restaurant tabs",
      description: isEs
        ? "Recibe puntos y reembolsos cada vez que pongas la tarjeta por el grupo."
        : "Unlock dining cashback and card rewards when you front the group check.",
      ctaLabel: isEs ? "Ver Recompensas" : "See Dining Rewards",
      href: resolveEnvUrl(
        process.env.OFFER_DINING_CARD_URL,
        process.env.NEXT_PUBLIC_OFFER_DINING_CARD_URL
      ),
    },
    cuisinePerk: {
      id: "cuisine-delivery-perk",
      category: "cuisine_perk",
      title: isEs
        ? cleanCuisine
          ? `¿Fan de ${cleanCuisine}? Obtén crédito para cenar`
          : "¿Con antojo mañana? Ahorra en tu próxima salida"
        : cleanCuisine
          ? `Love ${cleanCuisine}? Unlock local dining credit`
          : "Craving a rematch? Save on your next night out",
      description: isEs
        ? "Aprovecha reembolsos en restaurantes locales o descuentos en delivery."
        : "Get exclusive restaurant cashback or delivery perks on your next order.",
      ctaLabel: isEs ? "Ver Beneficios" : "View Dining Perks",
      href: resolveEnvUrl(
        process.env.OFFER_CUISINE_URL,
        process.env.NEXT_PUBLIC_OFFER_CUISINE_URL
      ),
    },
  };
}

/**
 * Selects contextually relevant dining, rideshare, or cuisine-matched offers
 * localized in English or Spanish. Never returns uncategorized generic banners.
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
