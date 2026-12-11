import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { banterEvents, receiptDiners } from "@/db/schema";
import { publishTableEvent } from "@/lib/sse-bus";

export async function POST(req: NextRequest) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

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

  if (event.type === "checkout.session.completed") {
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
        const [diner] = await tx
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
          .returning({ firstName: receiptDiners.firstName });

        if (diner) {
          await tx.insert(banterEvents).values({
            receiptId,
            type: "collections_notice",
            authorName: "TabSmack Collections",
            content: `Official $0.99 Petty Collections Notice filed against ${diner.firstName}. Pay up before the table starts charging interest.`,
          });
        }
      });

      publishTableEvent(slug, "banter_posted");
    }
  }

  return NextResponse.json({ received: true });
}
