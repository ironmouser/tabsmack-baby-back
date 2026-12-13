import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { banterEvents, receiptDiners } from "@/db/schema";
import { resolveRequestUserId } from "@/lib/auth";
import { getReceiptStateBySlug } from "@/lib/receipt-data";
import { publishTableEvent } from "@/lib/sse-bus";

const CollectionsSchema = z.object({
  dinerId: z.number().int().positive(),
});

/**
 * Free Petty Collections endpoint: logs a collections notice and posts to Banter Theater
 * while the client opens the native `sms:` deep link at zero API cost.
 */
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

  const owedFormatted = `$${(diner.totalWithTipCents / 100).toFixed(2)}`;

  await db.transaction(async (tx) => {
    await tx
      .update(receiptDiners)
      .set({ collectionsNotifiedAt: new Date() })
      .where(
        and(
          eq(receiptDiners.id, diner.dinerId),
          eq(receiptDiners.receiptId, state.receipt.id)
        )
      );

    await tx.insert(banterEvents).values({
      receiptId: state.receipt.id,
      type: "collections_notice",
      authorName:
        state.receipt.locale === "es"
          ? "Cobranza TabSmack"
          : "TabSmack Collections",
      content:
        state.receipt.locale === "es"
          ? `Recordatorio de cobro enviado a ${diner.firstName} por ${owedFormatted}. El reloj corre.`
          : `Petty Collections Reminder sent to ${diner.firstName} for ${owedFormatted}. Clock is ticking.`,
    });
  });

  publishTableEvent(slug, "banter_posted");

  return NextResponse.json({
    ok: true,
    owedFormatted,
    dinerName: diner.firstName,
  });
}
