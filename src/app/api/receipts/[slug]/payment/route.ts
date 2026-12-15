import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  receipts,
  receiptDiners,
  groupMembers,
  banterEvents,
} from "@/db/schema";
import { generateCashRoast } from "@/lib/receipt-ocr";
import { resolveRequestUserId } from "@/lib/auth";
import { normalizeLocale } from "@/lib/i18n";
import { publishTableEvent } from "@/lib/sse-bus";

const UpdatePaymentSchema = z.object({
  dinerId: z.number().int().positive(),
  paymentMethod: z
    .enum(["venmo", "cashapp", "zelle", "cash", "card"])
    .optional(),
  paymentStatus: z.enum(["unpaid", "pending", "paid"]).optional(),
  tipPercentOverride: z.number().int().min(0).max(100).nullable().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const body = await req.json();
  const parsed = UpdatePaymentSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payment update" },
      { status: 400 }
    );
  }

  const [receipt] = await db
    .select()
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  const [diner] = await db
    .select()
    .from(receiptDiners)
    .where(
      and(
        eq(receiptDiners.id, parsed.data.dinerId),
        eq(receiptDiners.receiptId, receipt.id)
      )
    )
    .limit(1);

  if (!diner) {
    return NextResponse.json({ error: "Diner not found" }, { status: 404 });
  }

  const nextMethod = parsed.data.paymentMethod ?? diner.paymentMethod;
  const nextStatus =
    parsed.data.paymentStatus ??
    (parsed.data.paymentMethod
      ? parsed.data.paymentMethod === "card"
        ? "paid"
        : "pending"
      : diner.paymentStatus);

  if (
    parsed.data.paymentStatus === "paid" &&
    nextMethod !== "card"
  ) {
    const callerUserId = await resolveRequestUserId();
    if (callerUserId === null || callerUserId !== receipt.ownerId) {
      return NextResponse.json(
        { error: "Only the host can mark non-card payments as paid" },
        { status: 403 }
      );
    }
  }

  let updatedCashCount = 1;

  const isNewCashSelection =
    parsed.data.paymentMethod === "cash" && diner.paymentMethod !== "cash";

  await db.transaction(async (tx) => {
    await tx
      .update(receiptDiners)
      .set({
        paymentMethod: nextMethod,
        paymentStatus: nextStatus,
        ...(parsed.data.tipPercentOverride !== undefined
          ? { tipPercentOverride: parsed.data.tipPercentOverride }
          : {}),
      })
      .where(eq(receiptDiners.id, diner.id));

    if (isNewCashSelection && diner.groupMemberId) {
      const [member] = await tx
        .update(groupMembers)
        .set({
          cashPaymentCount: sql`${groupMembers.cashPaymentCount} + 1`,
        })
        .where(eq(groupMembers.id, diner.groupMemberId))
        .returning({ cashPaymentCount: groupMembers.cashPaymentCount });
      if (member) {
        updatedCashCount = member.cashPaymentCount;
      }
    }
  });

  if (isNewCashSelection) {
    const roast = await generateCashRoast({
      dinerName: diner.firstName,
      cashPaymentCount: updatedCashCount,
      smackLevel: receipt.smackLevel,
      locale: normalizeLocale(receipt.locale),
      explicitMode: receipt.tier !== "free" && receipt.explicitMode,
    });

    await db.insert(banterEvents).values({
      receiptId: receipt.id,
      type: "cash_roast",
      authorName: "TabSmack AI",
      content: roast,
    });
    publishTableEvent(slug, "banter_posted");
  }

  publishTableEvent(slug, "payment_updated");
  return NextResponse.json({ ok: true });
}
