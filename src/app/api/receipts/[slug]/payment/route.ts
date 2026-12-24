import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  receipts,
  receiptDiners,
  groupMembers,
  banterEvents,
  roastAmmo,
} from "@/db/schema";
import { generateCashRoast } from "@/lib/receipt-ocr";
import { normalizeLocale } from "@/lib/i18n";
import { formatUserAmmoLines } from "@/lib/roast-variety";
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
  const isEditingMethodOrTip =
    (parsed.data.paymentMethod !== undefined &&
      parsed.data.paymentMethod !== diner.paymentMethod) ||
    parsed.data.tipPercentOverride !== undefined;

  const nextStatus =
    parsed.data.paymentStatus ??
    (isEditingMethodOrTip || parsed.data.paymentMethod !== undefined
      ? "pending"
      : diner.paymentStatus);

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
    const locale = normalizeLocale(receipt.locale);
    const [ammoRows, allDiners] = await Promise.all([
      db
        .select({
          scope: roastAmmo.scope,
          targetDinerId: roastAmmo.targetDinerId,
          text: roastAmmo.text,
        })
        .from(roastAmmo)
        .where(eq(roastAmmo.sessionId, receipt.id))
        .orderBy(asc(roastAmmo.createdAt)),
      db
        .select({ id: receiptDiners.id, firstName: receiptDiners.firstName })
        .from(receiptDiners)
        .where(eq(receiptDiners.receiptId, receipt.id)),
    ]);

    const dinerNameById = new Map(allDiners.map((d) => [d.id, d.firstName]));
    const relevantAmmo = ammoRows.filter(
      (a) => a.scope === "table" || a.targetDinerId === diner.id
    );
    const userAmmoLines = formatUserAmmoLines({
      ammoRows: relevantAmmo,
      dinerNameById,
      locale,
    });

    const roast = await generateCashRoast({
      dinerName: diner.firstName,
      cashPaymentCount: updatedCashCount,
      smackLevel: receipt.smackLevel,
      locale,
      explicitMode: receipt.tier !== "free" && receipt.explicitMode,
      personaId: receipt.tier !== "free" ? receipt.selectedPersona : null,
      userAmmoLines,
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
