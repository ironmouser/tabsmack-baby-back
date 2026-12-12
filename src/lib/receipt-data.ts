import "server-only";

import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  receipts,
  lineItems,
  itemClaims,
  receiptDiners,
  banterEvents,
} from "@/db/schema";
import {
  calculateSplit,
  type SplitCalculationResult,
  type SplitMode,
  type PaymentMethod,
} from "@/lib/split-math";
import {
  selectContextualOffer,
  type ContextualOffer,
} from "@/config/offers";

export interface HydratedLineItem {
  id: number;
  name: string;
  priceCents: number;
  isSharedEvenly: boolean;
  claimedByDinerIds: number[];
}

export interface HydratedDiner {
  id: number;
  firstName: string;
  paymentMethod: PaymentMethod;
  paymentStatus: "unpaid" | "pending" | "paid";
  tipPercentOverride: number | null;
  clapBackUsed: boolean;
  isMainUser: boolean;
  collectionsNotifiedAt: string | null;
}

export interface HostPaymentHandles {
  venmoHandle: string | null;
  cashappHandle: string | null;
  zelleContact: string | null;
}

export interface HydratedBanterEvent {
  id: number;
  type:
    | "table_roast"
    | "cash_roast"
    | "unclaimed_interrogation"
    | "clap_back"
    | "mic_drop"
    | "collections_notice";
  authorName: string;
  content: string;
  createdAt: string;
}

export interface HydratedReceiptState {
  receipt: {
    id: number;
    slug: string;
    restaurantName: string;
    subtotalCents: number;
    taxCents: number;
    surchargeCents: number;
    discountCents: number;
    tipPercent: number;
    hasAutoGratuity: boolean;
    splitMode: SplitMode;
    smackLevel: number;
    status: "open" | "settled";
    hasImage: boolean;
    cuisine: string | null;
    hasAlcohol: boolean;
    ticketSize: string | null;
    createdAt: string;
  };
  items: HydratedLineItem[];
  diners: HydratedDiner[];
  banter: HydratedBanterEvent[];
  split: SplitCalculationResult;
  offer: ContextualOffer;
  hostPaymentHandles: HostPaymentHandles;
}

export async function getReceiptStateBySlug(
  slug: string
): Promise<HydratedReceiptState | null> {
  const [receipt] = await db
    .select()
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return null;
  }

  const [items, diners, banter, ownerRows] = await Promise.all([
    db
      .select()
      .from(lineItems)
      .where(eq(lineItems.receiptId, receipt.id))
      .orderBy(asc(lineItems.id)),
    db
      .select()
      .from(receiptDiners)
      .where(eq(receiptDiners.receiptId, receipt.id))
      .orderBy(asc(receiptDiners.id)),
    db
      .select()
      .from(banterEvents)
      .where(eq(banterEvents.receiptId, receipt.id))
      .orderBy(desc(banterEvents.id)),
    db
      .select({
        venmoHandle: users.venmoHandle,
        cashappHandle: users.cashappHandle,
        zelleContact: users.zelleContact,
      })
      .from(users)
      .where(eq(users.id, receipt.ownerId))
      .limit(1),
  ]);
  const ownerHandles = ownerRows[0];

  const itemIds = items.map((i) => i.id);
  const claims =
    itemIds.length > 0
      ? await db
          .select()
          .from(itemClaims)
          .where(inArray(itemClaims.lineItemId, itemIds))
      : [];

  const claimsByItem = new Map<number, number[]>();
  for (const claim of claims) {
    const existing = claimsByItem.get(claim.lineItemId) ?? [];
    existing.push(claim.dinerId);
    claimsByItem.set(claim.lineItemId, existing);
  }

  const hydratedItems: HydratedLineItem[] = items.map((item) => ({
    id: item.id,
    name: item.name,
    priceCents: item.priceCents,
    isSharedEvenly: item.isSharedEvenly,
    claimedByDinerIds: claimsByItem.get(item.id) ?? [],
  }));

  const hydratedDiners: HydratedDiner[] = diners.map((diner, idx) => ({
    id: diner.id,
    firstName: diner.firstName,
    paymentMethod: diner.paymentMethod,
    paymentStatus: diner.paymentStatus,
    tipPercentOverride: diner.tipPercentOverride ?? null,
    clapBackUsed: diner.clapBackUsed,
    isMainUser: idx === 0,
    collectionsNotifiedAt: diner.collectionsNotifiedAt
      ? diner.collectionsNotifiedAt.toISOString()
      : null,
  }));

  const split = calculateSplit(
    {
      subtotalCents: receipt.subtotalCents,
      taxCents: receipt.taxCents,
      surchargeCents: receipt.surchargeCents,
      discountCents: receipt.discountCents,
      tipPercent: receipt.tipPercent,
      hasAutoGratuity: receipt.hasAutoGratuity,
      splitMode: receipt.splitMode,
    },
    hydratedItems,
    hydratedDiners
  );

  const offer = selectContextualOffer({
    cuisine: receipt.cuisine,
    hasAlcohol: receipt.hasAlcohol,
    ticketSize: receipt.ticketSize,
  });

  return {
    receipt: {
      id: receipt.id,
      slug: receipt.slug,
      restaurantName: receipt.restaurantName,
      subtotalCents: receipt.subtotalCents,
      taxCents: receipt.taxCents,
      surchargeCents: receipt.surchargeCents,
      discountCents: receipt.discountCents,
      tipPercent: receipt.tipPercent,
      hasAutoGratuity: receipt.hasAutoGratuity,
      splitMode: receipt.splitMode,
      smackLevel: receipt.smackLevel,
      status: receipt.status,
      hasImage: Boolean(receipt.imageKey),
      cuisine: receipt.cuisine,
      hasAlcohol: receipt.hasAlcohol,
      ticketSize: receipt.ticketSize,
      createdAt: receipt.createdAt.toISOString(),
    },
    items: hydratedItems,
    diners: hydratedDiners,
    banter: banter.map((b) => ({
      id: b.id,
      type: b.type,
      authorName: b.authorName,
      content: b.content,
      createdAt: b.createdAt.toISOString(),
    })),
    split,
    offer,
    hostPaymentHandles: {
      venmoHandle: ownerHandles?.venmoHandle ?? null,
      cashappHandle: ownerHandles?.cashappHandle ?? null,
      zelleContact: ownerHandles?.zelleContact ?? null,
    },
  };
}
