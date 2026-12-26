import "server-only";

import { asc, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  receipts,
  lineItems,
  itemClaims,
  receiptDiners,
  banterEvents,
  banterReactions,
  roastAmmo,
  roasts,
  roastReels,
  type BeatTiming,
  type TableSuperlative,
} from "@/db/schema";
import {
  computeBeatTimings,
  computeTranscriptWordTimings,
  type TranscriptWordTiming,
} from "@/lib/beat-timings";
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
import { normalizeLocale, type AppLocale } from "@/lib/i18n";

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

export interface BanterReactionSummary {
  emoji: string;
  count: number;
  dinerIds: number[];
}

export interface HydratedBanterEvent {
  id: number;
  roastId: string | null;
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
  reactions: BanterReactionSummary[];
}

export interface HydratedRoast {
  id: string;
  session_id: number;
  round_number: number;
  persona_id: string;
  tier: "text" | "audio";
  unlocked_by: string;
  unlocked_by_diner_id: number | null;
  status: "generating" | "ready" | "failed";
  script: string | null;
  audio_url: string | null;
  beat_timings: BeatTiming[] | null;
  word_timings: TranscriptWordTiming[] | null;
  superlatives: TableSuperlative[];
  error_message: string | null;
  explicit_mode: boolean;
  smack_level: number;
  locale: AppLocale;
  stripe_payment_intent_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface HydratedRoastReel {
  id: string;
  roastId: string | null;
  videoUrl: string;
  quoteText: string;
  clapBackText: string | null;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
}

export interface HydratedReceiptState {
  receipt: {
    id: number;
    slug: string;
    ownerId: number;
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
    locale: AppLocale;
    hasImage: boolean;
    cuisine: string | null;
    hasAlcohol: boolean;
    ticketSize: string | null;
    tier: "free" | "text_upgrade" | "audio_upgrade";
    selectedPersona: string;
    roastScript: string | null;
    roastAudioUrl: string | null;
    roastReelUrl: string | null;
    roastReelCreatedBy: string | null;
    roastReelExpiresAt: string | null;
    superlatives: TableSuperlative[];
    upgradedByName: string | null;
    upgradedByDinerId: number | null;
    explicitMode: boolean;
    ammoCount: number;
    createdAt: string;
  };
  roasts: HydratedRoast[];
  reels: HydratedRoastReel[];
  is_encore_eligible: boolean;
  freeEncoreTextCredits: number;
  items: HydratedLineItem[];
  diners: HydratedDiner[];
  banter: HydratedBanterEvent[];
  split: SplitCalculationResult;
  offer: ContextualOffer;
  hostPaymentHandles: HostPaymentHandles;
}

export async function getReceiptStateBySlug(
  slug: string,
  viewerLocale?: AppLocale
): Promise<HydratedReceiptState | null> {
  const [receipt] = await db
    .select()
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return null;
  }

  const [items, diners, banter, ownerRows, ammoCountRows, roastRows, reelRows] =
    await Promise.all([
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
        .orderBy(asc(banterEvents.id)),
      db
        .select({
          venmoHandle: users.venmoHandle,
          cashappHandle: users.cashappHandle,
          zelleContact: users.zelleContact,
        })
        .from(users)
        .where(eq(users.id, receipt.ownerId))
        .limit(1),
      db
        .select({ value: count() })
        .from(roastAmmo)
        .where(eq(roastAmmo.sessionId, receipt.id)),
      db
        .select()
        .from(roasts)
        .where(eq(roasts.sessionId, receipt.id))
        .orderBy(desc(roasts.roundNumber)),
      db
        .select()
        .from(roastReels)
        .where(eq(roastReels.receiptId, receipt.id))
        .orderBy(desc(roastReels.createdAt)),
    ]);
  const ownerHandles = ownerRows[0];

  const itemIds = items.map((i) => i.id);
  const banterIds = banter.map((b) => b.id);
  const [claims, reactionRows] = await Promise.all([
    itemIds.length > 0
      ? db
          .select()
          .from(itemClaims)
          .where(inArray(itemClaims.lineItemId, itemIds))
      : Promise.resolve([]),
    banterIds.length > 0
      ? db
          .select()
          .from(banterReactions)
          .where(inArray(banterReactions.banterEventId, banterIds))
          .orderBy(asc(banterReactions.id))
      : Promise.resolve([]),
  ]);

  const reactionsByBanterId = new Map<number, Map<string, number[]>>();
  for (const row of reactionRows) {
    let emojiMap = reactionsByBanterId.get(row.banterEventId);
    if (!emojiMap) {
      emojiMap = new Map<string, number[]>();
      reactionsByBanterId.set(row.banterEventId, emojiMap);
    }
    const ids = emojiMap.get(row.emoji) ?? [];
    ids.push(row.dinerId);
    emojiMap.set(row.emoji, ids);
  }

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

  const receiptLocale = normalizeLocale(receipt.locale);
  const offer = selectContextualOffer({
    cuisine: receipt.cuisine,
    hasAlcohol: receipt.hasAlcohol,
    ticketSize: receipt.ticketSize,
    grandTotalCents: split.grandTotalCents,
    locale: viewerLocale ?? receiptLocale,
  });

  const hydratedRoasts: HydratedRoast[] = roastRows.map((r) => {
    const rLocale = normalizeLocale(r.locale);
    const resolvedBeats =
      r.beatTimings ??
      (r.script && r.alignmentJson
        ? computeBeatTimings(r.script, r.alignmentJson, rLocale)
        : null);
    const resolvedWords = r.script
      ? computeTranscriptWordTimings(
          r.script,
          r.alignmentJson,
          resolvedBeats,
          rLocale
        )
      : null;

    return {
      id: r.id,
      session_id: r.sessionId,
      round_number: r.roundNumber,
      persona_id: r.personaId,
      tier: r.tier,
      unlocked_by: r.unlockedBy,
      unlocked_by_diner_id: r.unlockedByDinerId ?? null,
      status: r.status,
      script: r.script ?? null,
      audio_url: r.audioUrl ?? null,
      beat_timings: resolvedBeats,
      word_timings: resolvedWords,
      superlatives: r.superlativesJson ?? [],
      error_message: r.errorMessage ?? null,
      explicit_mode: r.explicitMode,
      smack_level: r.smackLevel,
      locale: normalizeLocale(r.locale),
      stripe_payment_intent_id: r.stripePaymentIntentId ?? null,
      created_at: r.createdAt.toISOString(),
      updated_at: r.updatedAt.toISOString(),
    };
  });

  const isEncoreEligible = hydratedRoasts.some((r) => r.status === "ready");
  // Backward compatibility: populate legacy single-roast fields from the latest roast (`roasts[0]`)
  const latestRoast = hydratedRoasts[0] ?? null;

  const REEL_TTL_MS = 72 * 60 * 60 * 1000;
  const nowMs = Date.now();
  const hydratedReels: HydratedRoastReel[] = reelRows
    .filter((row) => nowMs - row.createdAt.getTime() < REEL_TTL_MS)
    .map((row) => ({
      id: row.id,
      roastId: row.roastId ?? null,
      videoUrl: row.videoUrl,
      quoteText: row.quoteText,
      clapBackText: row.clapBackText ?? null,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      expiresAt: new Date(row.createdAt.getTime() + REEL_TTL_MS).toISOString(),
    }));

  if (
    hydratedReels.length === 0 &&
    receipt.roastReelUrl &&
    (!receipt.roastReelCreatedAt ||
      nowMs - receipt.roastReelCreatedAt.getTime() < REEL_TTL_MS)
  ) {
    const createdAtMs = receipt.roastReelCreatedAt?.getTime() ?? nowMs;
    hydratedReels.push({
      id: `legacy-${receipt.id}`,
      roastId: latestRoast?.id ?? null,
      videoUrl: receipt.roastReelUrl,
      quoteText: latestRoast?.script ?? receipt.roastScript ?? "",
      clapBackText: null,
      createdBy: receipt.roastReelCreatedBy ?? "Host",
      createdAt: new Date(createdAtMs).toISOString(),
      expiresAt: new Date(createdAtMs + REEL_TTL_MS).toISOString(),
    });
  }

  return {
    receipt: {
      id: receipt.id,
      slug: receipt.slug,
      ownerId: receipt.ownerId,
      restaurantName: receipt.restaurantName,
      subtotalCents: receipt.subtotalCents,
      taxCents: receipt.taxCents,
      surchargeCents: receipt.surchargeCents,
      discountCents: receipt.discountCents,
      tipPercent: receipt.tipPercent,
      hasAutoGratuity: receipt.hasAutoGratuity,
      splitMode: receipt.splitMode,
      smackLevel: latestRoast?.smack_level ?? receipt.smackLevel,
      status: receipt.status,
      locale: receiptLocale,
      hasImage: Boolean(receipt.imageKey),
      cuisine: receipt.cuisine,
      hasAlcohol: receipt.hasAlcohol,
      ticketSize: receipt.ticketSize,
      tier: hydratedRoasts.some((r) => r.tier === "audio")
        ? "audio_upgrade"
        : latestRoast
          ? "text_upgrade"
          : receipt.tier,
      selectedPersona: latestRoast?.persona_id ?? receipt.selectedPersona,
      roastScript: latestRoast?.script ?? receipt.roastScript,
      roastAudioUrl: latestRoast?.audio_url ?? receipt.roastAudioUrl,
      roastReelUrl:
        receipt.roastReelUrl &&
        (!receipt.roastReelCreatedAt ||
          Date.now() - receipt.roastReelCreatedAt.getTime() <
            72 * 60 * 60 * 1000)
          ? receipt.roastReelUrl
          : null,
      roastReelCreatedBy: receipt.roastReelCreatedBy ?? null,
      roastReelExpiresAt: receipt.roastReelCreatedAt
        ? new Date(
            receipt.roastReelCreatedAt.getTime() + 72 * 60 * 60 * 1000
          ).toISOString()
        : null,
      superlatives: latestRoast
        ? latestRoast.superlatives
        : (receipt.superlativesJson ?? []),
      upgradedByName: latestRoast?.unlocked_by ?? receipt.upgradedByName,
      upgradedByDinerId:
        latestRoast?.unlocked_by_diner_id ?? receipt.upgradedByDinerId ?? null,
      explicitMode: latestRoast
        ? latestRoast.explicit_mode
        : receipt.tier !== "free" && receipt.explicitMode,
      ammoCount: Number(ammoCountRows[0]?.value ?? 0),
      createdAt: receipt.createdAt.toISOString(),
    },
    roasts: hydratedRoasts,
    reels: hydratedReels,
    is_encore_eligible: isEncoreEligible,
    freeEncoreTextCredits: receipt.freeEncoreTextCredits,
    items: hydratedItems,
    diners: hydratedDiners,
    banter: banter.map((b) => {
      const emojiMap = reactionsByBanterId.get(b.id);
      const reactions: BanterReactionSummary[] = emojiMap
        ? Array.from(emojiMap.entries()).map(([emoji, dinerIds]) => ({
            emoji,
            count: dinerIds.length,
            dinerIds,
          }))
        : [];
      return {
        id: b.id,
        roastId: b.roastId ?? null,
        type: b.type,
        authorName: b.authorName,
        content: b.content,
        createdAt: b.createdAt.toISOString(),
        reactions,
      };
    }),
    split,
    offer,
    hostPaymentHandles: {
      venmoHandle: ownerHandles?.venmoHandle ?? null,
      cashappHandle: ownerHandles?.cashappHandle ?? null,
      zelleContact: ownerHandles?.zelleContact ?? null,
    },
  };
}

export interface RecentReceiptSummary {
  id: number;
  slug: string;
  restaurantName: string;
  status: "open" | "settled";
  dinerCount: number;
  settledCount: number;
  grandTotalCents: number;
  createdAt: string;
}

/**
 * Loads the authenticated host's recent tabs with diner settlement counts.
 */
export async function getUserRecentReceipts(
  ownerId: number,
  limitCount = 6
): Promise<RecentReceiptSummary[]> {
  const rows = await db
    .select({
      id: receipts.id,
      slug: receipts.slug,
      restaurantName: receipts.restaurantName,
      subtotalCents: receipts.subtotalCents,
      taxCents: receipts.taxCents,
      surchargeCents: receipts.surchargeCents,
      discountCents: receipts.discountCents,
      tipPercent: receipts.tipPercent,
      hasAutoGratuity: receipts.hasAutoGratuity,
      status: receipts.status,
      createdAt: receipts.createdAt,
    })
    .from(receipts)
    .where(eq(receipts.ownerId, ownerId))
    .orderBy(desc(receipts.id))
    .limit(limitCount);

  if (rows.length === 0) {
    return [];
  }

  const receiptIds = rows.map((r) => r.id);
  const dinerRows = await db
    .select({
      receiptId: receiptDiners.receiptId,
      paymentStatus: receiptDiners.paymentStatus,
    })
    .from(receiptDiners)
    .where(inArray(receiptDiners.receiptId, receiptIds));

  const countsByReceipt = new Map<number, { total: number; settled: number }>();
  for (const d of dinerRows) {
    const entry = countsByReceipt.get(d.receiptId) ?? { total: 0, settled: 0 };
    entry.total += 1;
    if (d.paymentStatus === "paid") {
      entry.settled += 1;
    }
    countsByReceipt.set(d.receiptId, entry);
  }

  return rows.map((r) => {
    const netFood = Math.max(0, r.subtotalCents - r.discountCents);
    const tip = r.hasAutoGratuity
      ? 0
      : Math.round((netFood * r.tipPercent) / 100);
    const grandTotalCents = netFood + r.taxCents + r.surchargeCents + tip;
    const counts = countsByReceipt.get(r.id) ?? { total: 0, settled: 0 };
    return {
      id: r.id,
      slug: r.slug,
      restaurantName: r.restaurantName,
      status: r.status,
      dinerCount: counts.total,
      settledCount: counts.settled,
      grandTotalCents,
      createdAt: r.createdAt.toISOString(),
    };
  });
}
