import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { receipts } from "@/db/schema";
import { getPersonaMetaById } from "@/lib/personas";

const CreateIntentSchema = z.object({
  slug: z.string().trim().min(1),
  tier: z.enum(["text_upgrade", "audio_upgrade"]),
  personaId: z.string().trim().min(1),
  locale: z.enum(["en", "es"]).optional(),
  hostName: z.string().trim().min(1).max(60).optional(),
  upgradedByDinerId: z.number().int().positive().nullable().optional(),
  explicitMode: z.boolean().optional(),
  smackLevel: z.number().int().min(1).max(4).optional(),
});

const TIER_PRICES_CENTS = {
  text_upgrade: 199,
  audio_upgrade: 399,
} as const;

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

  const { slug, tier, personaId, locale } = parsed.data;
  const persona = getPersonaMetaById(personaId, locale ?? "en");

  const [receipt] = await db
    .select({
      id: receipts.id,
      slug: receipts.slug,
      restaurantName: receipts.restaurantName,
      tier: receipts.tier,
      locale: receipts.locale,
      smackLevel: receipts.smackLevel,
    })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  if (
    receipt.tier === "audio_upgrade" ||
    (receipt.tier === "text_upgrade" && tier === "text_upgrade")
  ) {
    return NextResponse.json(
      { error: "This table already has that upgrade" },
      { status: 409 }
    );
  }

  const amountCents = TIER_PRICES_CENTS[tier];
  const hostName = parsed.data.hostName?.trim() || "Host";

  const stripe = new Stripe(secretKey);
  const paymentIntent = await stripe.paymentIntents.create({
    amount: amountCents,
    currency: "usd",
    automatic_payment_methods: { enabled: true },
    description: `TabSmack ${tier === "audio_upgrade" ? "Audio + Text Roast" : "Text Roast"} (${persona.name}) for ${receipt.restaurantName}`,
    metadata: {
      receiptId: String(receipt.id),
      slug: receipt.slug,
      tier,
      personaId: persona.id,
      locale: locale ?? (receipt.locale === "es" ? "es" : "en"),
      hostName,
      upgradedByDinerId: parsed.data.upgradedByDinerId
        ? String(parsed.data.upgradedByDinerId)
        : "",
      explicitMode: parsed.data.explicitMode ? "true" : "false",
      smackLevel: String(parsed.data.smackLevel ?? receipt.smackLevel),
    },
  });

  return NextResponse.json({
    clientSecret: paymentIntent.client_secret,
    paymentIntentId: paymentIntent.id,
    amountCents,
  });
}
