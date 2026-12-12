export type SplitMode = "itemized" | "even";
export type PaymentMethod = "venmo" | "cashapp" | "zelle" | "cash" | "card" | null;

export interface RawOcrLineItem {
  name: string;
  qty: number;
  totalPriceCents: number;
}

export interface ExpandedLineItem {
  name: string;
  priceCents: number;
}

export interface SplitLineItemInput {
  id: number;
  priceCents: number;
  isSharedEvenly: boolean;
  claimedByDinerIds: number[];
}

export interface SplitDinerInput {
  id: number;
  firstName: string;
  paymentMethod: PaymentMethod;
  isMainUser?: boolean;
  tipPercentOverride?: number | null;
}

export interface ReceiptMathInput {
  subtotalCents: number;
  taxCents: number;
  surchargeCents: number;
  discountCents: number;
  tipPercent: number;
  hasAutoGratuity: boolean;
  splitMode: SplitMode;
}

export interface DinerSplitBreakdown {
  dinerId: number;
  firstName: string;
  paymentMethod: PaymentMethod;
  foodCents: number;
  discountCents: number;
  taxCents: number;
  surchargeCents: number;
  autoGratuityCents: number;
  tipCents: number;
  effectiveTipPercent: number;
  isTipOverridden: boolean;
  /** Full amount owed via P2P/Cash (Food - Discount + Tax + Surcharge + Tip) */
  totalWithTipCents: number;
  /** Pre-tip card amount (Food - Discount + Tax + Surcharge; includes tip only if hasAutoGratuity) */
  cardAtTableCents: number;
}

export interface SplitCalculationResult {
  netFoodCents: number;
  tipCents: number;
  autoGratuityPercent: number;
  grandTotalCents: number;
  preTipGrandTotalCents: number;
  unclaimedItemIds: number[];
  unclaimedFoodCents: number;
  diners: DinerSplitBreakdown[];
  cardPayerCount: number;
  cardLimitWarning: boolean;
  /** Grand total minus sum of non-main-user card payers, absorbing any rounding pennies */
  mainUserCardRemainderCents: number;
}

/**
 * Expands any line item with qty > 1 into individual unit rows so diners
 * can claim single drinks/dishes independently. Distributes any remainder
 * pennies across the first `r` rows so the sum matches totalPriceCents exactly.
 */
export function expandLineItems(rawItems: RawOcrLineItem[]): ExpandedLineItem[] {
  const expanded: ExpandedLineItem[] = [];

  for (const item of rawItems) {
    const qty = Math.max(1, Math.round(item.qty || 1));
    const total = Math.round(item.totalPriceCents);

    if (qty === 1) {
      expanded.push({ name: item.name.trim(), priceCents: total });
      continue;
    }

    const baseUnit = Math.floor(total / qty);
    const remainder = total - baseUnit * qty;

    for (let i = 0; i < qty; i++) {
      const penny = i < remainder ? 1 : 0;
      expanded.push({
        name: item.name.trim(),
        priceCents: baseUnit + penny,
      });
    }
  }

  return expanded;
}

/**
 * Splits an integer amount across `count` buckets, giving any remainder
 * pennies to `absorberIndex` (e.g., the Main User).
 */
function distributeWithAbsorber(
  amountCents: number,
  count: number,
  absorberIndex: number
): number[] {
  if (count <= 0) return [];
  const base = Math.trunc(amountCents / count);
  const remainder = amountCents - base * count;
  const result = new Array<number>(count).fill(base);
  const targetIdx = absorberIndex >= 0 && absorberIndex < count ? absorberIndex : 0;
  result[targetIdx] += remainder;
  return result;
}

/**
 * Distributes `totalCents` proportionally to `weights`, giving any rounding
 * remainder to `absorberIndex` when `isFullyAllocated` is true.
 */
function distributeProportionally(
  totalCents: number,
  weights: number[],
  denominatorCents: number,
  absorberIndex: number,
  isFullyAllocated: boolean
): number[] {
  if (weights.length === 0) return [];
  if (denominatorCents <= 0 || totalCents === 0) {
    return new Array<number>(weights.length).fill(0);
  }

  const shares = weights.map((w) =>
    Math.round((totalCents * w) / denominatorCents)
  );

  if (isFullyAllocated && absorberIndex >= 0 && absorberIndex < shares.length) {
    const allocated = shares.reduce((acc, v) => acc + v, 0);
    shares[absorberIndex] += totalCents - allocated;
  }

  return shares;
}

export function calculateSplit(
  receipt: ReceiptMathInput,
  items: SplitLineItemInput[],
  diners: SplitDinerInput[]
): SplitCalculationResult {
  const netFoodCents = Math.max(0, receipt.subtotalCents - receipt.discountCents);
  const autoGratuityPercent =
    receipt.hasAutoGratuity && netFoodCents > 0
      ? Math.round((receipt.surchargeCents / netFoodCents) * 100)
      : 0;
  const defaultTipTotalCents = receipt.hasAutoGratuity
    ? 0
    : Math.round((netFoodCents * receipt.tipPercent) / 100);
  const preTipGrandTotalCents =
    netFoodCents + receipt.taxCents + receipt.surchargeCents;
  const grandTotalCents = preTipGrandTotalCents + defaultTipTotalCents;

  if (diners.length === 0) {
    const unclaimedFoodCents = items.reduce((sum, i) => sum + i.priceCents, 0);
    return {
      netFoodCents,
      tipCents: defaultTipTotalCents,
      autoGratuityPercent,
      grandTotalCents,
      preTipGrandTotalCents,
      unclaimedItemIds: items.map((i) => i.id),
      unclaimedFoodCents,
      diners: [],
      cardPayerCount: 0,
      cardLimitWarning: false,
      mainUserCardRemainderCents: preTipGrandTotalCents,
    };
  }

  const mainUserIndex = Math.max(
    0,
    diners.findIndex((d) => d.isMainUser)
  );
  const dinerIndexById = new Map<number, number>();
  diners.forEach((d, idx) => dinerIndexById.set(d.id, idx));

  const foodByDiner = new Array<number>(diners.length).fill(0);
  const unclaimedItemIds: number[] = [];
  let unclaimedFoodCents = 0;

  if (receipt.splitMode === "even") {
    const evenFood = distributeWithAbsorber(
      receipt.subtotalCents,
      diners.length,
      mainUserIndex
    );
    for (let i = 0; i < diners.length; i++) {
      foodByDiner[i] = evenFood[i];
    }
  } else {
    for (const item of items) {
      if (item.isSharedEvenly) {
        const shares = distributeWithAbsorber(
          item.priceCents,
          diners.length,
          mainUserIndex
        );
        for (let i = 0; i < diners.length; i++) {
          foodByDiner[i] += shares[i];
        }
        continue;
      }

      const validClaimerIndices = item.claimedByDinerIds
        .map((id) => dinerIndexById.get(id))
        .filter((idx): idx is number => idx !== undefined);

      if (validClaimerIndices.length === 0) {
        unclaimedItemIds.push(item.id);
        unclaimedFoodCents += item.priceCents;
        continue;
      }

      const absorberInClaimers = validClaimerIndices.indexOf(mainUserIndex);
      const shares = distributeWithAbsorber(
        item.priceCents,
        validClaimerIndices.length,
        absorberInClaimers >= 0 ? absorberInClaimers : 0
      );

      validClaimerIndices.forEach((dinerIdx, shareIdx) => {
        foodByDiner[dinerIdx] += shares[shareIdx];
      });
    }
  }

  const totalClaimedFood = foodByDiner.reduce((sum, v) => sum + v, 0);
  const isFullyAllocated =
    receipt.splitMode === "even" ||
    (unclaimedItemIds.length === 0 && totalClaimedFood === receipt.subtotalCents);

  const discountByDiner = distributeProportionally(
    receipt.discountCents,
    foodByDiner,
    receipt.subtotalCents,
    mainUserIndex,
    isFullyAllocated
  );

  const netFoodByDiner = foodByDiner.map((food, idx) =>
    Math.max(0, food - discountByDiner[idx])
  );

  const taxByDiner = distributeProportionally(
    receipt.taxCents,
    foodByDiner,
    receipt.subtotalCents,
    mainUserIndex,
    isFullyAllocated
  );

  const surchargeByDiner = distributeProportionally(
    receipt.surchargeCents,
    foodByDiner,
    receipt.subtotalCents,
    mainUserIndex,
    isFullyAllocated
  );

  const defaultTipByDiner = distributeProportionally(
    defaultTipTotalCents,
    netFoodByDiner,
    netFoodCents,
    mainUserIndex,
    isFullyAllocated
  );

  const tipByDiner = diners.map((diner, idx) => {
    if (
      diner.tipPercentOverride !== null &&
      diner.tipPercentOverride !== undefined
    ) {
      const pct = Math.max(0, Math.min(100, Math.round(diner.tipPercentOverride)));
      return Math.round((netFoodByDiner[idx] * pct) / 100);
    }
    return defaultTipByDiner[idx];
  });

  const totalTipCents = tipByDiner.reduce((sum, t) => sum + t, 0);
  const effectiveGrandTotalCents = preTipGrandTotalCents + totalTipCents;

  const breakdown: DinerSplitBreakdown[] = diners.map((diner, idx) => {
    const preTip =
      netFoodByDiner[idx] + taxByDiner[idx] + surchargeByDiner[idx];
    const totalWithTip = preTip + tipByDiner[idx];
    const isTipOverridden =
      diner.tipPercentOverride !== null &&
      diner.tipPercentOverride !== undefined;
    const effectiveTipPercent = isTipOverridden
      ? Math.max(0, Math.min(100, Math.round(diner.tipPercentOverride!)))
      : receipt.hasAutoGratuity
        ? 0
        : receipt.tipPercent;

    return {
      dinerId: diner.id,
      firstName: diner.firstName,
      paymentMethod: diner.paymentMethod,
      foodCents: foodByDiner[idx],
      discountCents: discountByDiner[idx],
      taxCents: taxByDiner[idx],
      surchargeCents: surchargeByDiner[idx],
      autoGratuityCents: receipt.hasAutoGratuity ? surchargeByDiner[idx] : 0,
      tipCents: tipByDiner[idx],
      effectiveTipPercent,
      isTipOverridden,
      totalWithTipCents: totalWithTip,
      cardAtTableCents: preTip,
    };
  });

  const cardPayers = breakdown.filter((d) => d.paymentMethod === "card");
  const cardPayerCount = cardPayers.length;
  const cardLimitWarning = cardPayerCount >= 5;

  const mainUserId = diners[mainUserIndex]?.id;
  const otherCardPayersPreTipSum = cardPayers
    .filter((d) => d.dinerId !== mainUserId)
    .reduce((sum, d) => sum + d.cardAtTableCents, 0);

  const mainUserCardRemainderCents = Math.max(
    0,
    preTipGrandTotalCents - otherCardPayersPreTipSum
  );

  return {
    netFoodCents,
    tipCents: totalTipCents,
    autoGratuityPercent,
    grandTotalCents: effectiveGrandTotalCents,
    preTipGrandTotalCents,
    unclaimedItemIds,
    unclaimedFoodCents,
    diners: breakdown,
    cardPayerCount,
    cardLimitWarning,
    mainUserCardRemainderCents,
  };
}
