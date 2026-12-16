import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { receipts, lineItems, itemClaims, receiptDiners } from "@/db/schema";
import { publishTableEvent } from "@/lib/sse-bus";

const ClaimActionSchema = z.object({
  lineItemId: z.number().int().positive(),
  dinerId: z.number().int().positive().optional(),
  toggleShared: z.boolean().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const body = await req.json();
  const parsed = ClaimActionSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid claim payload" }, { status: 400 });
  }

  const [receipt] = await db
    .select({ id: receipts.id })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  const [item] = await db
    .select()
    .from(lineItems)
    .where(
      and(
        eq(lineItems.id, parsed.data.lineItemId),
        eq(lineItems.receiptId, receipt.id)
      )
    )
    .limit(1);

  if (!item) {
    return NextResponse.json({ error: "Line item not found" }, { status: 404 });
  }

  if (parsed.data.toggleShared) {
    await db
      .update(lineItems)
      .set({ isSharedEvenly: !item.isSharedEvenly })
      .where(eq(lineItems.id, item.id));

    publishTableEvent(slug, "item_shared_toggled");
    return NextResponse.json({ ok: true });
  }

  if (!parsed.data.dinerId) {
    return NextResponse.json(
      { error: "dinerId is required to toggle claim" },
      { status: 400 }
    );
  }

  const [existingClaim] = await db
    .select()
    .from(itemClaims)
    .where(
      and(
        eq(itemClaims.lineItemId, item.id),
        eq(itemClaims.dinerId, parsed.data.dinerId)
      )
    )
    .limit(1);

  if (existingClaim) {
    await db.delete(itemClaims).where(eq(itemClaims.id, existingClaim.id));
  } else {
    await db.insert(itemClaims).values({
      lineItemId: item.id,
      dinerId: parsed.data.dinerId,
    });
  }

  // Reset self-reported paid status to pending if a diner edits their claims
  await db
    .update(receiptDiners)
    .set({ paymentStatus: "pending" })
    .where(
      and(
        eq(receiptDiners.id, parsed.data.dinerId),
        eq(receiptDiners.receiptId, receipt.id),
        eq(receiptDiners.paymentStatus, "paid")
      )
    );

  publishTableEvent(slug, "claim_toggled");
  return NextResponse.json({ ok: true });
}
