import type { TableTier } from "./personas";

export type UpgradeTargetTier = "text_upgrade" | "audio_upgrade";
export type PriceLadderSlot = "PRICE_T_ROAST_199" | "PRICE_FULL_UPGRADE_299";

/**
 * Normalizes spec tier aliases (`t_roast` / `full`) to DB enum values (`text_upgrade` / `audio_upgrade`).
 */
export function normalizeUpgradeTargetTier(
  tier: "text_upgrade" | "audio_upgrade" | "t_roast" | "full"
): UpgradeTargetTier {
  if (tier === "t_roast" || tier === "text_upgrade") {
    return "text_upgrade";
  }
  return "audio_upgrade";
}

export type RoastTier = "text" | "audio";
export type PricingTier = "base" | "encore";
export type RoastPriceEnvKey =
  | "STRIPE_PRICE_ROAST_TEXT_BASE"
  | "STRIPE_PRICE_ROAST_AUDIO_BASE"
  | "STRIPE_PRICE_ROAST_TEXT_ENCORE"
  | "STRIPE_PRICE_ROAST_AUDIO_ENCORE";

/**
 * Maps DB enum (`text_upgrade` / `audio_upgrade`) or spec tier (`t_roast` / `full` / `text` / `audio`)
 * to the multi-round roast tier (`text` | `audio`).
 */
export function toRoastTier(
  tier: "text_upgrade" | "audio_upgrade" | "t_roast" | "full" | "text" | "audio"
): RoastTier {
  if (tier === "text" || tier === "t_roast" || tier === "text_upgrade") {
    return "text";
  }
  return "audio";
}

/**
 * Converts a multi-round roast tier (`text` | `audio`) to the legacy table tier enum.
 */
export function toLegacyTableTier(tier: RoastTier): UpgradeTargetTier {
  return tier === "audio" ? "audio_upgrade" : "text_upgrade";
}

/**
 * Server-authoritative Base vs. Encore pricing for multi-round roasts:
 * - Round 1 (`existingActiveRoastCount === 0`): Base ($1.99 text / $2.99 audio, includes 1 free Encore Text)
 * - Round 2+ (`existingActiveRoastCount >= 1`): Encore ($0.99 text / $1.99 audio)
 */
export function resolveRoundPricing(
  existingActiveRoastCount: number,
  tier: RoastTier
): {
  pricingTier: PricingTier;
  targetRound: number;
  amountCents: number;
  priceEnvKey: RoastPriceEnvKey;
} {
  const isEncore = existingActiveRoastCount >= 1;
  if (isEncore) {
    return {
      pricingTier: "encore",
      targetRound: existingActiveRoastCount + 1,
      amountCents: tier === "audio" ? 199 : 99,
      priceEnvKey:
        tier === "audio"
          ? "STRIPE_PRICE_ROAST_AUDIO_ENCORE"
          : "STRIPE_PRICE_ROAST_TEXT_ENCORE",
    };
  }

  return {
    pricingTier: "base",
    targetRound: 1,
    amountCents: tier === "audio" ? 299 : 199,
    priceEnvKey:
      tier === "audio"
        ? "STRIPE_PRICE_ROAST_AUDIO_BASE"
        : "STRIPE_PRICE_ROAST_TEXT_BASE",
  };
}

/**
 * Pay-the-difference pricing ladder (kept for backward compatibility with single-roast UI):
 * - `free` -> `text_upgrade` (`t_roast`): $1.99 (`PRICE_T_ROAST_199`)
 * - `free` -> `audio_upgrade` (`full`): $2.99 (`PRICE_FULL_UPGRADE_299`)
 * - `text_upgrade` (`t_roast`) -> `audio_upgrade` (`full`): $1.00 (pay just the difference)
 * - `audio_upgrade` (`full`) -> any: $0.00 (already unlocked)
 */
export function resolveUpgradePricing(
  currentTier: TableTier,
  targetTier: UpgradeTargetTier
): {
  amountCents: number;
  isPayTheDifference: boolean;
  priceSlot: PriceLadderSlot | null;
} {
  if (currentTier === "audio_upgrade") {
    return { amountCents: 0, isPayTheDifference: false, priceSlot: null };
  }

  if (targetTier === "text_upgrade") {
    if (currentTier === "text_upgrade") {
      return { amountCents: 0, isPayTheDifference: false, priceSlot: null };
    }
    return {
      amountCents: 199,
      isPayTheDifference: false,
      priceSlot: "PRICE_T_ROAST_199",
    };
  }

  // targetTier === "audio_upgrade" (Full Table + RoastReel)
  if (currentTier === "text_upgrade") {
    return {
      amountCents: 100,
      isPayTheDifference: true,
      priceSlot: "PRICE_FULL_UPGRADE_299",
    };
  }

  return {
    amountCents: 299,
    isPayTheDifference: false,
    priceSlot: "PRICE_FULL_UPGRADE_299",
  };
}
