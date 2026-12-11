import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { receipts, receiptDiners } from "@/db/schema";
import { publishTableEvent } from "@/lib/sse-bus";

const JoinDinerSchema = z.object({
  firstName: z.string().trim().min(1).max(32),
  groupMemberId: z.number().int().positive().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const body = await req.json();
  const parsed = JoinDinerSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "First name is required" },
      { status: 400 }
    );
  }

  const [receipt] = await db
    .select({ id: receipts.id })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  const [diner] = await db
    .insert(receiptDiners)
    .values({
      receiptId: receipt.id,
      groupMemberId: parsed.data.groupMemberId ?? null,
      firstName: parsed.data.firstName,
      paymentMethod: null,
      paymentStatus: "unpaid",
    })
    .returning();

  publishTableEvent(slug, "diner_joined");

  return NextResponse.json({ diner }, { status: 201 });
}
