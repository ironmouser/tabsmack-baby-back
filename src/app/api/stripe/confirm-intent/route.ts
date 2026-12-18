import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { receipts } from "@/db/schema";
import { publishTableEvent } from "@/lib/sse-bus";

const ConfirmIntentSchema = z.object({
  paymentIntentId: z.string().trim().min(1),
});

export async function POST(req: NextRequest) {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    return NextResponse.json(
      { error: "Stripe is not configured" },
      { status: 503 }
    );
  }

  const body = await req.json();
  const parsed = ConfirmIntentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "paymentIntentId is required" },
      { status: 400 }
    );
  }

  const stripe = new Stripe(secretKey);
  const paymentIntent = await stripe.paymentIntents.retrieve(
    parsed.data.paymentIntentId
  );

  if (paymentIntent.status !== "succeeded") {
    return NextResponse.json(
      { error: `Payment is ${paymentIntent.status}, not succeeded` },
      { status: 402 }
    );
  }

  const receiptId = Number(paymentIntent.metadata?.receiptId);
  const slug = paymentIntent.metadata?.slug;
  const tier = paymentIntent.metadata?.tier;
  const personaId = paymentIntent.metadata?.personaId || "east_coast";
  const hostName = paymentIntent.metadata?.hostName || "Host";
  const rawUpgraderId = Number(paymentIntent.metadata?.upgradedByDinerId);
  const upgradedByDinerId =
    Number.isInteger(rawUpgraderId) && rawUpgraderId > 0 ? rawUpgraderId : null;
  const explicitMode = paymentIntent.metadata?.explicitMode === "true";
  const rawSmackLevel = Number(paymentIntent.metadata?.smackLevel);
  const metaSmackLevel = [1, 2, 3, 4].includes(rawSmackLevel)
    ? rawSmackLevel
    : undefined;
  const metaLocale =
    paymentIntent.metadata?.locale === "es"
      ? "es"
      : paymentIntent.metadata?.locale === "en"
        ? "en"
        : undefined;

  if (
    !Number.isInteger(receiptId) ||
    receiptId <= 0 ||
    !slug ||
    (tier !== "text_upgrade" && tier !== "audio_upgrade")
  ) {
    return NextResponse.json(
      { error: "Invalid PaymentIntent metadata" },
      { status: 400 }
    );
  }

  const [existingReceipt] = await db
    .select({
      tier: receipts.tier,
      selectedPersona: receipts.selectedPersona,
      locale: receipts.locale,
      smackLevel: receipts.smackLevel,
      explicitMode: receipts.explicitMode,
    })
    .from(receipts)
    .where(eq(receipts.id, receiptId))
    .limit(1);

  const settingsChanged =
    !existingReceipt ||
    existingReceipt.tier === "free" ||
    existingReceipt.selectedPersona !== personaId ||
    (metaLocale !== undefined && existingReceipt.locale !== metaLocale) ||
    (metaSmackLevel !== undefined &&
      existingReceipt.smackLevel !== metaSmackLevel) ||
    existingReceipt.explicitMode !== explicitMode;

  await db
    .update(receipts)
    .set({
      tier,
      selectedPersona: personaId,
      ...(metaLocale ? { locale: metaLocale } : {}),
      stripePaymentIntentId: paymentIntent.id,
      upgradedByName: hostName,
      upgradedByDinerId,
      explicitMode,
      ...(metaSmackLevel !== undefined ? { smackLevel: metaSmackLevel } : {}),
      ...(settingsChanged ? { roastScript: null } : {}),
      roastAudioUrl: null,
      roastAlignmentJson: null,
    })
    .where(eq(receipts.id, receiptId));

  publishTableEvent(slug, "table_upgraded");

  return NextResponse.json({
    ok: true,
    slug,
    tier,
    personaId,
    locale: metaLocale,
    upgradedByName: hostName,
    upgradedByDinerId,
    explicitMode,
  });
}
