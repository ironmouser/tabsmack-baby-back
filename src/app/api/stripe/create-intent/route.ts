import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { receiptDiners, receipts, roasts } from "@/db/schema";
import { getPersonaMetaById } from "@/lib/personas";
import { triggerRoastGenerationInBackground } from "@/lib/roast-generator";
import { publishTableEvent } from "@/lib/sse-bus";
import {
  countActiveRoasts,
  getStripePriceIdForSlot,
} from "@/lib/stripe-roast";
import {
  resolveRoundPricing,
  toLegacyTableTier,
  toRoastTier,
} from "@/lib/upgrade-pricing";

const CreateIntentSchema = z.object({
  slug: z.string().trim().min(1),
  tier: z.enum(["text_upgrade", "audio_upgrade", "t_roast", "full", "text", "audio"]),
  personaId: z.string().trim().min(1),
  locale: z.enum(["en", "es"]).optional(),
  hostName: z.string().trim().min(1).max(60).optional(),
  upgradedByDinerId: z.number().int().positive().nullable().optional(),
  dinerClientId: z.string().trim().max(128).optional(),
  explicitMode: z.boolean().optional(),
  smackLevel: z.number().int().min(1).max(4).optional(),
  promoCode: z.string().trim().max(64).optional(),
});

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = CreateIntentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid upgrade parameters" },
      { status: 400 }
    );
  }

  const { slug, personaId, locale } = parsed.data;
  const roastTier = toRoastTier(parsed.data.tier);
  const legacyTier = toLegacyTableTier(roastTier);
  const persona = getPersonaMetaById(personaId, locale ?? "en");

  const [receipt] = await db
    .select({
      id: receipts.id,
      slug: receipts.slug,
      restaurantName: receipts.restaurantName,
      tier: receipts.tier,
      freeEncoreTextCredits: receipts.freeEncoreTextCredits,
      locale: receipts.locale,
      smackLevel: receipts.smackLevel,
      selectedPersona: receipts.selectedPersona,
      explicitMode: receipts.explicitMode,
      explicitConfirmedAt: receipts.explicitConfirmedAt,
    })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  // Determine Base vs. Encore vs. Pre-Launch Pay-the-Difference pricing server-side
  const [pendingTextRound1] =
    roastTier === "audio"
      ? await db
          .select({ id: roasts.id })
          .from(roasts)
          .where(
            and(
              eq(roasts.sessionId, receipt.id),
              eq(roasts.roundNumber, 1),
              eq(roasts.tier, "text"),
              eq(roasts.status, "generating"),
              isNull(roasts.script)
            )
          )
          .limit(1)
      : [];

  const existingActiveRoastCount = pendingTextRound1
    ? 0
    : await countActiveRoasts(receipt.id);
  const pricing = resolveRoundPricing(existingActiveRoastCount, roastTier);
  const configuredStripePriceId = getStripePriceIdForSlot(pricing.priceEnvKey);

  const baseAmountCents = pendingTextRound1 ? 100 : pricing.amountCents;
  const hostName = parsed.data.hostName?.trim() || "Host";
  const resolvedLocale = locale ?? (receipt.locale === "es" ? "es" : "en");
  const resolvedSmackLevel = parsed.data.smackLevel ?? receipt.smackLevel;
  const resolvedExplicitMode = Boolean(parsed.data.explicitMode);
  const resolvedExplicitConfirmedAt = resolvedExplicitMode
    ? new Date()
    : null;
  const dinerClientId = parsed.data.dinerClientId?.trim() || "";

  // Bundled free Encore Text Roast redemption (bypasses Stripe Checkout completely)
  if (
    pricing.pricingTier === "encore" &&
    roastTier === "text" &&
    receipt.freeEncoreTextCredits > 0
  ) {
    const redemptionResult = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${receipt.id})`);

      const [redeemed] = await tx
        .update(receipts)
        .set({
          freeEncoreTextCredits: sql`${receipts.freeEncoreTextCredits} - 1`,
        })
        .where(
          and(
            eq(receipts.id, receipt.id),
            gt(receipts.freeEncoreTextCredits, 0)
          )
        )
        .returning({ freeEncoreTextCredits: receipts.freeEncoreTextCredits });

      if (!redeemed) {
        return null;
      }

      const [maxRow] = await tx
        .select({
          maxRound: sql<number>`COALESCE(MAX(${roasts.roundNumber}), 0)`,
        })
        .from(roasts)
        .where(eq(roasts.sessionId, receipt.id));
      const nextRoundNumber = Number(maxRow?.maxRound ?? 0) + 1;

      const [inserted] = await tx
        .insert(roasts)
        .values({
          sessionId: receipt.id,
          roundNumber: nextRoundNumber,
          personaId: persona.id,
          tier: "text",
          unlockedBy: hostName,
          unlockedByDinerId: parsed.data.upgradedByDinerId ?? null,
          status: "generating",
          explicitMode: resolvedExplicitMode,
          explicitConfirmedAt: resolvedExplicitConfirmedAt,
          smackLevel: resolvedSmackLevel,
          locale: resolvedLocale,
          stripePaymentIntentId: null,
        })
        .returning({ id: roasts.id, roundNumber: roasts.roundNumber });

      await tx
        .update(receiptDiners)
        .set({ clapBackUsed: false })
        .where(eq(receiptDiners.receiptId, receipt.id));

      await tx
        .update(receipts)
        .set({
          selectedPersona: persona.id,
          locale: resolvedLocale,
          upgradedByName: hostName,
          upgradedByDinerId: parsed.data.upgradedByDinerId ?? null,
          explicitMode: resolvedExplicitMode,
          ...(resolvedExplicitConfirmedAt
            ? {
                explicitConfirmedAt:
                  receipt.explicitConfirmedAt ?? resolvedExplicitConfirmedAt,
              }
            : {}),
          smackLevel: resolvedSmackLevel,
          roastScript: null,
          roastAudioUrl: null,
          roastAlignmentJson: null,
        })
        .where(eq(receipts.id, receipt.id));

      return inserted;
    });

    if (!redemptionResult) {
      return NextResponse.json(
        {
          error:
            resolvedLocale === "es"
              ? "Este Encore Text gratis ya fue usado."
              : "This free Encore Text Roast has already been redeemed.",
        },
        { status: 409 }
      );
    }

    publishTableEvent(slug, "roast_started", {
      roast_id: redemptionResult.id,
      round_number: redemptionResult.roundNumber,
      persona_id: persona.id,
      tier: "text",
      unlocked_by: hostName,
      status: "generating",
    });
    publishTableEvent(slug, "table_upgraded");
    triggerRoastGenerationInBackground({
      slug,
      roastId: redemptionResult.id,
    });

    return NextResponse.json({
      freeUpgrade: true,
      redeemedFreeCredit: true,
      roastId: redemptionResult.id,
      roundNumber: redemptionResult.roundNumber,
      pricingTier: "encore",
      targetRound: redemptionResult.roundNumber,
      amountCents: 0,
      discountCents: baseAmountCents,
      appliedPromoCode: null,
    });
  }

  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    return NextResponse.json(
      { error: "Stripe is not configured yet (missing STRIPE_SECRET_KEY)." },
      { status: 503 }
    );
  }

  const stripe = new Stripe(secretKey);
  let amountCents: number = baseAmountCents;
  let discountCents = 0;
  let appliedPromoCode: string | null = null;

  const rawPromoCode = parsed.data.promoCode?.trim();
  if (rawPromoCode) {
    const promos = await stripe.promotionCodes.list({
      code: rawPromoCode,
      active: true,
      limit: 1,
      expand: ["data.coupon"],
    });
    const promo = promos.data[0];
    if (!promo) {
      return NextResponse.json(
        { error: "Invalid or expired promo code." },
        { status: 400 }
      );
    }

    const promoRecord = promo as unknown as {
      coupon?: Stripe.Coupon | string;
      promotion?: { coupon?: Stripe.Coupon | string | null };
    };
    const rawCoupon = promoRecord.coupon ?? promoRecord.promotion?.coupon;
    const coupon =
      typeof rawCoupon === "string"
        ? await stripe.coupons.retrieve(rawCoupon)
        : rawCoupon;

    if (!coupon || !coupon.valid) {
      return NextResponse.json(
        { error: "Invalid or expired promo code." },
        { status: 400 }
      );
    }

    if (coupon.percent_off) {
      discountCents = Math.round((baseAmountCents * coupon.percent_off) / 100);
    } else if (coupon.amount_off) {
      if (coupon.currency && coupon.currency.toLowerCase() !== "usd") {
        return NextResponse.json(
          { error: "Promo code currency does not match USD." },
          { status: 400 }
        );
      }
      discountCents = coupon.amount_off;
    }

    discountCents = Math.min(baseAmountCents, Math.max(0, discountCents));
    amountCents = baseAmountCents - discountCents;
    appliedPromoCode = promo.code;
  }

  // 100% off promo code unlocks immediately without charging a card
  if (amountCents === 0) {
    const createdRoast = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(${receipt.id})`);
      const [existingPendingText1] =
        roastTier === "audio"
          ? await tx
              .select({ id: roasts.id, roundNumber: roasts.roundNumber })
              .from(roasts)
              .where(
                and(
                  eq(roasts.sessionId, receipt.id),
                  eq(roasts.roundNumber, 1),
                  eq(roasts.tier, "text"),
                  eq(roasts.status, "generating"),
                  isNull(roasts.script)
                )
              )
              .limit(1)
          : [];

      let targetRoastRow: { id: string; roundNumber: number };
      if (existingPendingText1) {
        const [updated] = await tx
          .update(roasts)
          .set({
            personaId: persona.id,
            tier: "audio",
            unlockedBy: hostName,
            unlockedByDinerId: parsed.data.upgradedByDinerId ?? null,
            explicitMode: resolvedExplicitMode,
            explicitConfirmedAt: resolvedExplicitConfirmedAt,
            smackLevel: resolvedSmackLevel,
            locale: resolvedLocale,
            updatedAt: new Date(),
          })
          .where(eq(roasts.id, existingPendingText1.id))
          .returning({ id: roasts.id, roundNumber: roasts.roundNumber });
        targetRoastRow = updated;
      } else {
        const [maxRow] = await tx
          .select({
            maxRound: sql<number>`COALESCE(MAX(${roasts.roundNumber}), 0)`,
          })
          .from(roasts)
          .where(eq(roasts.sessionId, receipt.id));
        const nextRoundNumber = Number(maxRow?.maxRound ?? 0) + 1;

        const [inserted] = await tx
          .insert(roasts)
          .values({
            sessionId: receipt.id,
            roundNumber: nextRoundNumber,
            personaId: persona.id,
            tier: roastTier,
            unlockedBy: hostName,
            unlockedByDinerId: parsed.data.upgradedByDinerId ?? null,
            status: "generating",
            explicitMode: resolvedExplicitMode,
            explicitConfirmedAt: resolvedExplicitConfirmedAt,
            smackLevel: resolvedSmackLevel,
            locale: resolvedLocale,
            stripePaymentIntentId: null,
          })
          .returning({ id: roasts.id, roundNumber: roasts.roundNumber });
        targetRoastRow = inserted;
      }

      await tx
        .update(receiptDiners)
        .set({ clapBackUsed: false })
        .where(eq(receiptDiners.receiptId, receipt.id));

      const effectiveLegacyTier =
        receipt.tier === "audio_upgrade" || roastTier === "audio"
          ? "audio_upgrade"
          : legacyTier;

      const grantsFreeEncoreText =
        targetRoastRow.roundNumber === 1 && roastTier === "audio";

      await tx
        .update(receipts)
        .set({
          tier: effectiveLegacyTier,
          selectedPersona: persona.id,
          locale: resolvedLocale,
          upgradedByName: hostName,
          upgradedByDinerId: parsed.data.upgradedByDinerId ?? null,
          explicitMode: resolvedExplicitMode,
          ...(resolvedExplicitConfirmedAt
            ? {
                explicitConfirmedAt:
                  receipt.explicitConfirmedAt ?? resolvedExplicitConfirmedAt,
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
        .where(eq(receipts.id, receipt.id));

      return targetRoastRow;
    });

    publishTableEvent(slug, "roast_started", {
      roast_id: createdRoast.id,
      round_number: createdRoast.roundNumber,
      persona_id: persona.id,
      tier: roastTier,
      unlocked_by: hostName,
      status: "generating",
    });
    publishTableEvent(slug, "table_upgraded");
    triggerRoastGenerationInBackground({
      slug,
      roastId: createdRoast.id,
    });

    return NextResponse.json({
      freeUpgrade: true,
      roastId: createdRoast.id,
      roundNumber: createdRoast.roundNumber,
      pricingTier: pricing.pricingTier,
      targetRound: createdRoast.roundNumber,
      amountCents: 0,
      discountCents,
      appliedPromoCode,
    });
  }

  // Stripe requires a minimum charge of $0.50 USD
  if (amountCents < 50) {
    amountCents = 50;
    discountCents = baseAmountCents - 50;
  }

  // Express Wallets & Link: automatic_payment_methods enables Apple Pay, Google Pay, and Stripe Link
  const paymentIntent = await stripe.paymentIntents.create({
    amount: amountCents,
    currency: "usd",
    automatic_payment_methods: { enabled: true },
    description: `TabSmack Round ${pricing.targetRound} ${
      pricing.pricingTier === "encore" ? "Encore " : ""
    }${roastTier === "audio" ? "Audio Roast + RoastReel" : "T-Roast Text"} (${
      persona.name
    }) for ${receipt.restaurantName}`,
    metadata: {
      // Phase 2 multi-round metadata
      session_id: String(receipt.id),
      persona_id: persona.id,
      tier: roastTier,
      unlocked_by: hostName,
      diner_client_id: dinerClientId,
      target_round: String(pricing.targetRound),
      pricing_tier: pricing.pricingTier,
      priceSlot: pricing.priceEnvKey,
      ...(configuredStripePriceId
        ? { stripePriceId: configuredStripePriceId }
        : {}),
      // Legacy metadata aliases for backward compatibility
      receiptId: String(receipt.id),
      slug: receipt.slug,
      legacyTier,
      personaId: persona.id,
      hostName,
      locale: resolvedLocale,
      upgradedByDinerId: parsed.data.upgradedByDinerId
        ? String(parsed.data.upgradedByDinerId)
        : "",
      explicitMode: resolvedExplicitMode ? "true" : "false",
      ...(resolvedExplicitConfirmedAt
        ? { explicitConfirmedAt: resolvedExplicitConfirmedAt.toISOString() }
        : {}),
      smackLevel: String(resolvedSmackLevel),
      ...(appliedPromoCode ? { promoCode: appliedPromoCode } : {}),
    },
  });

  return NextResponse.json({
    clientSecret: paymentIntent.client_secret,
    paymentIntentId: paymentIntent.id,
    amountCents,
    discountCents,
    appliedPromoCode,
    pricingTier: pricing.pricingTier,
    targetRound: pricing.targetRound,
  });
}
