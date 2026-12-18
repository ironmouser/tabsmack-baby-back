import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { receipts } from "@/db/schema";
import { getPersonaMetaById } from "@/lib/personas";
import { publishTableEvent } from "@/lib/sse-bus";
import {
  normalizeUpgradeTargetTier,
  resolveUpgradePricing,
} from "@/lib/upgrade-pricing";

const CreateIntentSchema = z.object({
  slug: z.string().trim().min(1),
  tier: z.enum(["text_upgrade", "audio_upgrade", "t_roast", "full"]),
  personaId: z.string().trim().min(1),
  locale: z.enum(["en", "es"]).optional(),
  hostName: z.string().trim().min(1).max(60).optional(),
  upgradedByDinerId: z.number().int().positive().nullable().optional(),
  explicitMode: z.boolean().optional(),
  smackLevel: z.number().int().min(1).max(4).optional(),
  promoCode: z.string().trim().max(64).optional(),
});

export async function POST(req: NextRequest) {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    return NextResponse.json(
      { error: "Stripe is not configured yet (missing STRIPE_SECRET_KEY)." },
      { status: 503 }
    );
  }

  const body = await req.json();
  const parsed = CreateIntentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid upgrade parameters" },
      { status: 400 }
    );
  }

  const { slug, personaId, locale } = parsed.data;
  const tier = normalizeUpgradeTargetTier(parsed.data.tier);
  const persona = getPersonaMetaById(personaId, locale ?? "en");

  const [receipt] = await db
    .select({
      id: receipts.id,
      slug: receipts.slug,
      restaurantName: receipts.restaurantName,
      tier: receipts.tier,
      locale: receipts.locale,
      smackLevel: receipts.smackLevel,
      selectedPersona: receipts.selectedPersona,
      explicitMode: receipts.explicitMode,
    })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  const pricing = resolveUpgradePricing(receipt.tier, tier);
  if (pricing.amountCents <= 0 || !pricing.priceSlot) {
    return NextResponse.json(
      { error: "This table already has that upgrade" },
      { status: 409 }
    );
  }

  const configuredStripePriceId =
    pricing.priceSlot === "PRICE_T_ROAST_199"
      ? process.env.PRICE_T_ROAST_199?.trim() ||
        process.env.STRIPE_PRICE_T_ROAST_199?.trim() ||
        ""
      : process.env.PRICE_FULL_UPGRADE_399?.trim() ||
        process.env.STRIPE_PRICE_FULL_UPGRADE_399?.trim() ||
        "";

  const baseAmountCents = pricing.amountCents;
  const hostName = parsed.data.hostName?.trim() || "Host";
  const resolvedLocale = locale ?? (receipt.locale === "es" ? "es" : "en");
  const resolvedSmackLevel = parsed.data.smackLevel ?? receipt.smackLevel;
  const resolvedExplicitMode = Boolean(parsed.data.explicitMode);
  const settingsChanged =
    receipt.selectedPersona !== persona.id ||
    receipt.locale !== resolvedLocale ||
    receipt.smackLevel !== resolvedSmackLevel ||
    receipt.explicitMode !== resolvedExplicitMode;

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
    await db
      .update(receipts)
      .set({
        tier,
        selectedPersona: persona.id,
        locale: resolvedLocale,
        upgradedByName: hostName,
        upgradedByDinerId: parsed.data.upgradedByDinerId ?? null,
        explicitMode: resolvedExplicitMode,
        smackLevel: resolvedSmackLevel,
        ...(receipt.tier === "free" || settingsChanged
          ? { roastScript: null }
          : {}),
        roastAudioUrl: null,
        roastAlignmentJson: null,
      })
      .where(eq(receipts.id, receipt.id));

    publishTableEvent(slug, "table_upgraded");

    return NextResponse.json({
      freeUpgrade: true,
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

  const paymentIntent = await stripe.paymentIntents.create({
    amount: amountCents,
    currency: "usd",
    automatic_payment_methods: { enabled: true },
    description: `TabSmack ${
      tier === "audio_upgrade"
        ? pricing.isPayTheDifference
          ? "Upgrade to Full Table + RoastReel (Difference)"
          : "Full Table + RoastReel"
        : "T-Roast Text Upgrade"
    } (${persona.name}) for ${receipt.restaurantName}`,
    metadata: {
      receiptId: String(receipt.id),
      slug: receipt.slug,
      tier,
      priceSlot: pricing.priceSlot,
      ...(configuredStripePriceId ? { stripePriceId: configuredStripePriceId } : {}),
      isPayTheDifference: pricing.isPayTheDifference ? "true" : "false",
      personaId: persona.id,
      locale: resolvedLocale,
      hostName,
      upgradedByDinerId: parsed.data.upgradedByDinerId
        ? String(parsed.data.upgradedByDinerId)
        : "",
      explicitMode: resolvedExplicitMode ? "true" : "false",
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
  });
}
