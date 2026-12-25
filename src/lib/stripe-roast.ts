import "server-only";

import type Stripe from "stripe";
import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { receiptDiners, receipts, roasts } from "@/db/schema";
import { publishTableEvent } from "@/lib/sse-bus";
import {
  toLegacyTableTier,
  type RoastPriceEnvKey,
  type RoastTier,
} from "@/lib/upgrade-pricing";

export function getStripePriceIdForSlot(slot: RoastPriceEnvKey): string {
  switch (slot) {
    case "STRIPE_PRICE_ROAST_TEXT_BASE":
      return (
        process.env.STRIPE_PRICE_ROAST_TEXT_BASE?.trim() ||
        process.env.PRICE_T_ROAST_199?.trim() ||
        process.env.STRIPE_PRICE_T_ROAST_199?.trim() ||
        ""
      );
    case "STRIPE_PRICE_ROAST_AUDIO_BASE":
      return (
        process.env.STRIPE_PRICE_ROAST_AUDIO_BASE?.trim() ||
        process.env.PRICE_FULL_UPGRADE_299?.trim() ||
        process.env.STRIPE_PRICE_FULL_UPGRADE_299?.trim() ||
        ""
      );
    case "STRIPE_PRICE_ROAST_TEXT_ENCORE":
      return process.env.STRIPE_PRICE_ROAST_TEXT_ENCORE?.trim() || "";
    case "STRIPE_PRICE_ROAST_AUDIO_ENCORE":
      return process.env.STRIPE_PRICE_ROAST_AUDIO_ENCORE?.trim() || "";
  }
}

/**
 * Counts existing roasts for a session that occupy a round (`generating` or `ready`).
 */
export async function countActiveRoasts(sessionId: number): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(roasts)
    .where(
      and(
        eq(roasts.sessionId, sessionId),
        inArray(roasts.status, ["generating", "ready"])
      )
    );
  return Number(row?.value ?? 0);
}

export interface RoastPaymentMetadata {
  sessionId: number;
  slug: string;
  personaId: string;
  tier: RoastTier;
  unlockedBy: string;
  unlockedByDinerId: number | null;
  dinerClientId: string | null;
  targetRound: number;
  explicitMode: boolean;
  explicitConfirmedAt?: string;
  smackLevel?: number;
  locale?: "en" | "es";
}

export function parseRoastPaymentMetadata(
  metadata: Stripe.Metadata | null | undefined
): RoastPaymentMetadata | null {
  if (!metadata) return null;

  const sessionId = Number(metadata.session_id ?? metadata.receiptId);
  const slug = metadata.slug?.trim();
  const rawTier = metadata.tier ?? metadata.legacyTier;
  const tier: RoastTier | null =
    rawTier === "text" || rawTier === "text_upgrade"
      ? "text"
      : rawTier === "audio" || rawTier === "audio_upgrade"
        ? "audio"
        : null;

  if (!Number.isInteger(sessionId) || sessionId <= 0 || !slug || !tier) {
    return null;
  }

  const personaId =
    metadata.persona_id?.trim() || metadata.personaId?.trim() || "east_coast";
  const unlockedBy =
    metadata.unlocked_by?.trim() || metadata.hostName?.trim() || "Host";
  const rawDinerId = Number(metadata.upgradedByDinerId);
  const unlockedByDinerId =
    Number.isInteger(rawDinerId) && rawDinerId > 0 ? rawDinerId : null;
  const dinerClientId = metadata.diner_client_id?.trim() || null;

  const rawTargetRound = Number(metadata.target_round);
  const targetRound =
    Number.isInteger(rawTargetRound) && rawTargetRound >= 1
      ? rawTargetRound
      : 1;

  const explicitMode = metadata.explicitMode === "true";
  const rawConfirmedAt = metadata.explicitConfirmedAt?.trim();
  const explicitConfirmedAt =
    explicitMode && rawConfirmedAt && !Number.isNaN(Date.parse(rawConfirmedAt))
      ? rawConfirmedAt
      : undefined;
  const rawSmackLevel = Number(metadata.smackLevel);
  const smackLevel = [1, 2, 3, 4].includes(rawSmackLevel)
    ? rawSmackLevel
    : undefined;
  const locale =
    metadata.locale === "es"
      ? "es"
      : metadata.locale === "en"
        ? "en"
        : undefined;

  return {
    sessionId,
    slug,
    personaId,
    tier,
    unlockedBy,
    unlockedByDinerId,
    dinerClientId,
    targetRound,
    explicitMode,
    explicitConfirmedAt,
    smackLevel,
    locale,
  };
}

export type ProcessRoastPaymentResult =
  | {
      status: "already_processed";
      roastId: string;
      roundNumber: number;
    }
  | {
      status: "duplicate_round_1";
      originalUnlockedBy: string;
      refunded: boolean;
    }
  | {
      status: "created";
      roastId: string;
      roundNumber: number;
    };

/**
 * Idempotently processes a completed roast payment inside a DB transaction protected
 * by a per-session PostgreSQL advisory lock:
 * - Replaying the same PaymentIntent returns `already_processed` immediately.
 * - Two simultaneous Round 1 checkouts: the second is auto-refunded via Stripe and
 *   emits `roast_duplicate_refunded` via SSE.
 * - Intentional Round 2+ checkouts: assigns `MAX(round_number) + 1` atomically so
 *   concurrent Round 2 purchases become Round 2 and Round 3 without collisions.
 */
export async function processRoastPaymentSucceeded(params: {
  stripe: Stripe;
  paymentIntentId: string;
  meta: RoastPaymentMetadata;
}): Promise<ProcessRoastPaymentResult> {
  const { stripe, paymentIntentId, meta } = params;

  // Fast-path idempotency check outside the lock
  const [alreadyExisting] = await db
    .select({ id: roasts.id, roundNumber: roasts.roundNumber })
    .from(roasts)
    .where(eq(roasts.stripePaymentIntentId, paymentIntentId))
    .limit(1);

  if (alreadyExisting) {
    return {
      status: "already_processed",
      roastId: alreadyExisting.id,
      roundNumber: alreadyExisting.roundNumber,
    };
  }

  const txResult = await db.transaction(async (tx) => {
    // Serialize concurrent roast creations for this session
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${meta.sessionId})`);

    // Re-check idempotency inside the lock
    const [existingByPi] = await tx
      .select({ id: roasts.id, roundNumber: roasts.roundNumber })
      .from(roasts)
      .where(eq(roasts.stripePaymentIntentId, paymentIntentId))
      .limit(1);

    if (existingByPi) {
      return {
        status: "already_processed" as const,
        roastId: existingByPi.id,
        roundNumber: existingByPi.roundNumber,
      };
    }

    // Round 1 race-condition guard (allow in-place Text -> Audio pay-the-difference upgrade if Round 1 is still un-generated)
    const [existingPendingTextRound1] =
      meta.targetRound === 1 && meta.tier === "audio"
        ? await tx
            .select({ id: roasts.id, roundNumber: roasts.roundNumber })
            .from(roasts)
            .where(
              and(
                eq(roasts.sessionId, meta.sessionId),
                eq(roasts.roundNumber, 1),
                eq(roasts.tier, "text"),
                eq(roasts.status, "generating"),
                isNull(roasts.script)
              )
            )
            .limit(1)
        : [];

    if (meta.targetRound === 1 && !existingPendingTextRound1) {
      const [existingRound1] = await tx
        .select({ id: roasts.id, unlockedBy: roasts.unlockedBy })
        .from(roasts)
        .where(
          and(
            eq(roasts.sessionId, meta.sessionId),
            eq(roasts.roundNumber, 1),
            inArray(roasts.status, ["generating", "ready"])
          )
        )
        .limit(1);

      if (existingRound1) {
        return {
          status: "duplicate_round_1" as const,
          originalUnlockedBy: existingRound1.unlockedBy,
        };
      }
    }

    const [receiptRow] = await tx
      .select({
        tier: receipts.tier,
        locale: receipts.locale,
        smackLevel: receipts.smackLevel,
        explicitConfirmedAt: receipts.explicitConfirmedAt,
      })
      .from(receipts)
      .where(eq(receipts.id, meta.sessionId))
      .limit(1);

    const resolvedLocale =
      meta.locale ?? (receiptRow?.locale === "es" ? "es" : "en");
    const resolvedSmackLevel =
      meta.smackLevel ?? receiptRow?.smackLevel ?? 2;
    const resolvedExplicitConfirmedAt = meta.explicitMode
      ? meta.explicitConfirmedAt
        ? new Date(meta.explicitConfirmedAt)
        : new Date()
      : null;

    let savedRoast: { id: string; roundNumber: number };
    if (existingPendingTextRound1) {
      const [updated] = await tx
        .update(roasts)
        .set({
          personaId: meta.personaId,
          tier: "audio",
          unlockedBy: meta.unlockedBy,
          unlockedByDinerId: meta.unlockedByDinerId,
          explicitMode: meta.explicitMode,
          explicitConfirmedAt: resolvedExplicitConfirmedAt,
          smackLevel: resolvedSmackLevel,
          locale: resolvedLocale,
          stripePaymentIntentId: paymentIntentId,
          updatedAt: new Date(),
        })
        .where(eq(roasts.id, existingPendingTextRound1.id))
        .returning({
          id: roasts.id,
          roundNumber: roasts.roundNumber,
        });
      savedRoast = updated;
    } else {
      // Assign next available round_number atomically
      const [maxRow] = await tx
        .select({
          maxRound: sql<number>`COALESCE(MAX(${roasts.roundNumber}), 0)`,
        })
        .from(roasts)
        .where(eq(roasts.sessionId, meta.sessionId));

      const nextRoundNumber = Number(maxRow?.maxRound ?? 0) + 1;

      const [inserted] = await tx
        .insert(roasts)
        .values({
          sessionId: meta.sessionId,
          roundNumber: nextRoundNumber,
          personaId: meta.personaId,
          tier: meta.tier,
          unlockedBy: meta.unlockedBy,
          unlockedByDinerId: meta.unlockedByDinerId,
          status: "generating",
          explicitMode: meta.explicitMode,
          explicitConfirmedAt: resolvedExplicitConfirmedAt,
          smackLevel: resolvedSmackLevel,
          locale: resolvedLocale,
          stripePaymentIntentId: paymentIntentId,
        })
        .returning({
          id: roasts.id,
          roundNumber: roasts.roundNumber,
        });
      savedRoast = inserted;
    }

    // Reset each diner's 1-turn Clap Back allowance for the newly unlocked round
    await tx
      .update(receiptDiners)
      .set({ clapBackUsed: false })
      .where(eq(receiptDiners.receiptId, meta.sessionId));

    const effectiveLegacyTier =
      receiptRow?.tier === "audio_upgrade" || meta.tier === "audio"
        ? "audio_upgrade"
        : toLegacyTableTier(meta.tier);

    // Grant 1 free Encore Text Roast credit atomically when purchasing Round 1 Audio + RoastReel
    const grantsFreeEncoreText =
      savedRoast.roundNumber === 1 && meta.tier === "audio";

    // Mirror to legacy single-roast columns on receipts for backward compatibility
    await tx
      .update(receipts)
      .set({
        tier: effectiveLegacyTier,
        selectedPersona: meta.personaId,
        locale: resolvedLocale,
        stripePaymentIntentId: paymentIntentId,
        upgradedByName: meta.unlockedBy,
        upgradedByDinerId: meta.unlockedByDinerId,
        explicitMode: meta.explicitMode,
        ...(resolvedExplicitConfirmedAt
          ? {
              explicitConfirmedAt:
                receiptRow?.explicitConfirmedAt ?? resolvedExplicitConfirmedAt,
            }
          : {}),
        smackLevel: resolvedSmackLevel,
        roastScript: null,
        roastAudioUrl: null,
        roastAlignmentJson: null,
        ...(grantsFreeEncoreText
          ? {
              freeEncoreTextCredits: sql`${receipts.freeEncoreTextCredits} + 1`,
            }
          : {}),
      })
      .where(eq(receipts.id, meta.sessionId));

    return {
      status: "created" as const,
      roastId: savedRoast.id,
      roundNumber: savedRoast.roundNumber,
    };
  });

  if (txResult.status === "already_processed") {
    return txResult;
  }

  if (txResult.status === "duplicate_round_1") {
    let refunded = false;
    try {
      await stripe.refunds.create({
        payment_intent: paymentIntentId,
        reason: "duplicate",
      });
      refunded = true;
    } catch (refundErr) {
      console.error(
        `[stripe-roast] Failed to auto-refund duplicate Round 1 PaymentIntent ${paymentIntentId}:`,
        refundErr
      );
    }

    const message =
      meta.locale === "es"
        ? `Ya lo desbloqueó ${txResult.originalUnlockedBy}: tu cargo fue reembolsado.`
        : `Already unlocked by ${txResult.originalUnlockedBy}: your charge was refunded.`;

    publishTableEvent(meta.slug, "roast_duplicate_refunded", {
      diner_client_id: meta.dinerClientId,
      unlocked_by_original: txResult.originalUnlockedBy,
      message,
    });

    return {
      status: "duplicate_round_1",
      originalUnlockedBy: txResult.originalUnlockedBy,
      refunded,
    };
  }

  publishTableEvent(meta.slug, "roast_started", {
    roast_id: txResult.roastId,
    round_number: txResult.roundNumber,
    persona_id: meta.personaId,
    tier: meta.tier,
    unlocked_by: meta.unlockedBy,
    status: "generating",
  });
  publishTableEvent(meta.slug, "table_upgraded");

  return txResult;
}
