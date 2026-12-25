import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { z } from "zod";
import { triggerRoastGenerationInBackground } from "@/lib/roast-generator";
import {
  parseRoastPaymentMetadata,
  processRoastPaymentSucceeded,
} from "@/lib/stripe-roast";
import { toLegacyTableTier } from "@/lib/upgrade-pricing";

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
      {
        error: `Payment is ${paymentIntent.status}, not succeeded`,
        paymentStatus: paymentIntent.status,
      },
      { status: 402 }
    );
  }

  const meta = parseRoastPaymentMetadata(paymentIntent.metadata);
  if (!meta) {
    return NextResponse.json(
      { error: "Invalid PaymentIntent metadata" },
      { status: 400 }
    );
  }

  const result = await processRoastPaymentSucceeded({
    stripe,
    paymentIntentId: paymentIntent.id,
    meta,
  });

  if (result.status === "duplicate_round_1") {
    return NextResponse.json(
      {
        ok: false,
        duplicate: true,
        refunded: result.refunded,
        unlockedByOriginal: result.originalUnlockedBy,
        message:
          meta.locale === "es"
            ? `Ya lo desbloqueó ${result.originalUnlockedBy}: tu cargo fue reembolsado.`
            : `Already unlocked by ${result.originalUnlockedBy}: your charge was refunded.`,
      },
      { status: 409 }
    );
  }

  triggerRoastGenerationInBackground({
    slug: meta.slug,
    roastId: result.roastId,
  });

  return NextResponse.json({
    ok: true,
    slug: meta.slug,
    roastId: result.roastId,
    roundNumber: result.roundNumber,
    tier: toLegacyTableTier(meta.tier),
    roastTier: meta.tier,
    personaId: meta.personaId,
    locale: meta.locale,
    upgradedByName: meta.unlockedBy,
    upgradedByDinerId: meta.unlockedByDinerId,
    explicitMode: meta.explicitMode,
    smackLevel: meta.smackLevel,
  });
}
