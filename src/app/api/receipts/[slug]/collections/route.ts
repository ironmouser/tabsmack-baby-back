import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { z } from "zod";
import { getReceiptStateBySlug } from "@/lib/receipt-data";
import { resolveRequestUserId } from "@/lib/auth";

const CollectionsSchema = z.object({
  dinerId: z.number().int().positive(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const body = await req.json();
  const parsed = CollectionsSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid dinerId is required" },
      { status: 400 }
    );
  }

  const [state, callerUserId] = await Promise.all([
    getReceiptStateBySlug(slug),
    resolveRequestUserId(),
  ]);
  if (!state) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  if (callerUserId === null || callerUserId !== state.receipt.ownerId) {
    return NextResponse.json(
      { error: "Only the host can send Petty Collections" },
      { status: 403 }
    );
  }

  const diner = state.split.diners.find(
    (d) => d.dinerId === parsed.data.dinerId
  );
  if (!diner) {
    return NextResponse.json({ error: "Diner not found" }, { status: 404 });
  }

  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json({
      demoMode: true,
      message:
        "Petty Collections ($0.99) preview triggered. Add STRIPE_SECRET_KEY to enable live Stripe Checkout.",
    });
  }

  const stripe = new Stripe(secretKey);
  const origin = req.nextUrl.origin;
  const owedFormatted = `$${(diner.totalWithTipCents / 100).toFixed(2)}`;

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    metadata: {
      receiptId: String(state.receipt.id),
      dinerId: String(diner.dinerId),
      slug,
    },
    line_items: [
      {
        price_data: {
          currency: "usd",
          unit_amount: 99,
          product_data: {
            name: "TabSmack Petty Collections Notice",
            description: `Official $0.99 reminder for ${diner.firstName} (${owedFormatted} owed from ${state.receipt.restaurantName})`,
          },
        },
        quantity: 1,
      },
    ],
    success_url: `${origin}/s/${slug}?tab=summary&collections=sent`,
    cancel_url: `${origin}/s/${slug}?tab=summary`,
  });

  return NextResponse.json({ url: session.url });
}
