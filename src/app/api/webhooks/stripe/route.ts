import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { banterEvents, receiptDiners, receipts } from "@/db/schema";
import { publishTableEvent } from "@/lib/sse-bus";

export async function POST(req: NextRequest) {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  if (!secretKey || !webhookSecret) {
    return NextResponse.json(
      { error: "Stripe webhook is not configured" },
      { status: 503 }
    );
  }

  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json(
      { error: "Missing stripe-signature header" },
      { status: 400 }
    );
  }

  const rawBody = await req.text();
  const stripe = new Stripe(secretKey);

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    console.error("[stripe/webhook] Signature verification failed:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (event.type === "payment_intent.succeeded") {
    const paymentIntent = event.data.object as Stripe.PaymentIntent;
    const receiptId = Number(paymentIntent.metadata?.receiptId);
    const slug = paymentIntent.metadata?.slug;
    const tier = paymentIntent.metadata?.tier;
    const personaId = paymentIntent.metadata?.personaId || "east_coast";
    const hostName = paymentIntent.metadata?.hostName || "Host";
    const rawUpgraderId = Number(paymentIntent.metadata?.upgradedByDinerId);
    const upgradedByDinerId =
      Number.isInteger(rawUpgraderId) && rawUpgraderId > 0
        ? rawUpgraderId
        : null;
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
      Number.isInteger(receiptId) &&
      receiptId > 0 &&
      slug &&
      (tier === "text_upgrade" || tier === "audio_upgrade")
    ) {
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
          ...(metaSmackLevel !== undefined
            ? { smackLevel: metaSmackLevel }
            : {}),
        })
        .where(eq(receipts.id, receiptId));

      publishTableEvent(slug, "table_upgraded");
    }
  } else if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const receiptId = Number(session.metadata?.receiptId);
    const dinerId = Number(session.metadata?.dinerId);
    const slug = session.metadata?.slug;

    if (
      Number.isInteger(receiptId) &&
      receiptId > 0 &&
      Number.isInteger(dinerId) &&
      dinerId > 0 &&
      slug
    ) {
      await db.transaction(async (tx) => {
        const [[diner], [recRow]] = await Promise.all([
          tx
            .update(receiptDiners)
            .set({
              collectionsNotifiedAt: new Date(),
              collectionsSessionId: session.id,
            })
            .where(
              and(
                eq(receiptDiners.id, dinerId),
                eq(receiptDiners.receiptId, receiptId)
              )
            )
            .returning({ firstName: receiptDiners.firstName }),
          tx
            .select({ locale: receipts.locale })
            .from(receipts)
            .where(eq(receipts.id, receiptId))
            .limit(1),
        ]);

        if (diner) {
          const isEs = recRow?.locale === "es";
          await tx.insert(banterEvents).values({
            receiptId,
            type: "collections_notice",
            authorName: isEs ? "Cobranza TabSmack" : "TabSmack Collections",
            content: isEs
              ? `Aviso oficial de cobranza emitido contra ${diner.firstName}.`
              : `Official Petty Collections Notice filed against ${diner.firstName}.`,
          });
        }
      });

      publishTableEvent(slug, "banter_posted");
    }
  }

  return NextResponse.json({ received: true });
}
