import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { receiptDiners, receipts } from "@/db/schema";
import { resolveRequestUserId } from "@/lib/auth";
import { publishTableEvent } from "@/lib/sse-bus";

const PatchSettingsSchema = z.object({
  explicitMode: z.boolean(),
  dinerId: z.number().int().positive().nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = PatchSettingsSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid settings payload" },
      { status: 400 }
    );
  }

  const [receipt] = await db
    .select({
      id: receipts.id,
      slug: receipts.slug,
      ownerId: receipts.ownerId,
      tier: receipts.tier,
      upgradedByDinerId: receipts.upgradedByDinerId,
    })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  if (receipt.tier === "free") {
    return NextResponse.json(
      { error: "After Dark Mode (18+) is only available on upgraded tables" },
      { status: 403 }
    );
  }

  const callerUserId = await resolveRequestUserId();
  const isHost = callerUserId !== null && callerUserId === receipt.ownerId;

  let isUpgraderDiner = false;
  if (
    !isHost &&
    receipt.upgradedByDinerId !== null &&
    parsed.data.dinerId === receipt.upgradedByDinerId
  ) {
    const [diner] = await db
      .select({ id: receiptDiners.id })
      .from(receiptDiners)
      .where(
        and(
          eq(receiptDiners.id, parsed.data.dinerId),
          eq(receiptDiners.receiptId, receipt.id)
        )
      )
      .limit(1);
    isUpgraderDiner = Boolean(diner);
  }

  if (!isHost && !isUpgraderDiner) {
    return NextResponse.json(
      { error: "Only the table host or upgrade purchaser can change 18+ mode" },
      { status: 403 }
    );
  }

  await db
    .update(receipts)
    .set({ explicitMode: parsed.data.explicitMode })
    .where(eq(receipts.id, receipt.id));

  publishTableEvent(slug, "settings_updated");

  return NextResponse.json({
    ok: true,
    explicitMode: parsed.data.explicitMode,
  });
}
