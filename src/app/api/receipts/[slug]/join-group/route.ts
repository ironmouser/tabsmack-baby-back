import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  receipts,
  groups,
  groupMembers,
  receiptDiners,
} from "@/db/schema";

const JoinGroupSchema = z.object({
  dinerId: z.number().int().positive().optional(),
  firstName: z.string().trim().min(1).max(40),
  phone: z.string().trim().min(7).max(24),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const body = await req.json();
  const parsed = JoinGroupSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid first name and phone number are required" },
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

  const member = await db.transaction(async (tx) => {
    let targetGroupId = receipt.groupId;

    if (targetGroupId === null) {
      const [createdGroup] = await tx
        .insert(groups)
        .values({
          ownerId: receipt.ownerId,
          name: `${receipt.restaurantName} Crew`,
        })
        .returning();

      targetGroupId = createdGroup.id;

      await tx
        .update(receipts)
        .set({ groupId: targetGroupId })
        .where(eq(receipts.id, receipt.id));
    }

    const [insertedMember] = await tx
      .insert(groupMembers)
      .values({
        groupId: targetGroupId,
        firstName: parsed.data.firstName,
        phone: parsed.data.phone,
      })
      .returning();

    if (parsed.data.dinerId !== undefined) {
      await tx
        .update(receiptDiners)
        .set({ groupMemberId: insertedMember.id })
        .where(
          and(
            eq(receiptDiners.id, parsed.data.dinerId),
            eq(receiptDiners.receiptId, receipt.id)
          )
        );
    }

    return insertedMember;
  });

  return NextResponse.json({ ok: true, member }, { status: 201 });
}
