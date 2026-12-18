import type { TableTier } from "./personas";

export type UpgradeTargetTier = "text_upgrade" | "audio_upgrade";
export type PriceLadderSlot = "PRICE_T_ROAST_199" | "PRICE_FULL_UPGRADE_399";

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

/**
 * Pay-the-difference pricing ladder:
 * - `free` -> `text_upgrade` (`t_roast`): $1.99 (`PRICE_T_ROAST_199`)
 * - `free` -> `audio_upgrade` (`full`): $3.99 (`PRICE_FULL_UPGRADE_399`)
 * - `text_upgrade` (`t_roast`) -> `audio_upgrade` (`full`): $1.99 (`PRICE_T_ROAST_199`, pay just the difference)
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
      amountCents: 199,
      isPayTheDifference: true,
      priceSlot: "PRICE_T_ROAST_199",
    };
  }

  return {
    amountCents: 399,
    isPayTheDifference: false,
    priceSlot: "PRICE_FULL_UPGRADE_399",
  };
}
