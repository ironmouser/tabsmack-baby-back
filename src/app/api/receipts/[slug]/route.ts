import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  receipts,
  groups,
  lineItems,
  banterEvents,
} from "@/db/schema";
import { getReceiptStateBySlug } from "@/lib/receipt-data";
import { generateTableRoast } from "@/lib/receipt-ocr";
import { publishTableEvent } from "@/lib/sse-bus";

const PatchReceiptSchema = z.object({
  tipPercent: z.number().int().min(0).max(100).optional(),
  splitMode: z.enum(["itemized", "even"]).optional(),
  smackLevel: z.number().int().min(1).max(4).optional(),
  groupName: z.string().trim().min(1).max(60).optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const state = await getReceiptStateBySlug(slug);

  if (!state) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  return NextResponse.json(state);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const body = await req.json();
  const parsed = PatchReceiptSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid receipt update payload" },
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

  const { tipPercent, splitMode, smackLevel, groupName } = parsed.data;

  let nextGroupId = receipt.groupId;
  if (groupName) {
    const [existingGroup] = await db
      .select()
      .from(groups)
      .where(
        and(eq(groups.ownerId, receipt.ownerId), eq(groups.name, groupName))
      )
      .limit(1);

    if (existingGroup) {
      nextGroupId = existingGroup.id;
    } else {
      const [createdGroup] = await db
        .insert(groups)
        .values({ ownerId: receipt.ownerId, name: groupName })
        .returning();
      nextGroupId = createdGroup.id;
    }
  }

  const nextSplitMode = splitMode ?? receipt.splitMode;
  const nextSmackLevel = smackLevel ?? receipt.smackLevel;
  const nextTipPercent = tipPercent ?? receipt.tipPercent;

  const roastNeedsRegen =
    (splitMode !== undefined && splitMode !== receipt.splitMode) ||
    (smackLevel !== undefined && smackLevel !== receipt.smackLevel);

  await db
    .update(receipts)
    .set({
      tipPercent: nextTipPercent,
      splitMode: nextSplitMode,
      smackLevel: nextSmackLevel,
      groupId: nextGroupId,
    })
    .where(eq(receipts.id, receipt.id));

  if (roastNeedsRegen) {
    const items = await db
      .select()
      .from(lineItems)
      .where(eq(lineItems.receiptId, receipt.id))
      .orderBy(asc(lineItems.id));

    let roastContent: string;
    try {
      roastContent = await generateTableRoast({
        restaurantName: receipt.restaurantName,
        items: items.map((i) => ({
          name: i.name,
          priceCents: i.priceCents,
        })),
        subtotalCents: receipt.subtotalCents,
        splitMode: nextSplitMode,
        smackLevel: nextSmackLevel,
      });
    } catch {
      roastContent = `Welcome to ${receipt.restaurantName} — time to see who suddenly develops amnesia about that last round.`;
    }

    await db.insert(banterEvents).values({
      receiptId: receipt.id,
      type: "table_roast",
      authorName: "TabSmack AI",
      content: roastContent,
    });
    publishTableEvent(slug, "banter_posted");
  }

  publishTableEvent(slug, "claim_toggled");

  const updated = await getReceiptStateBySlug(slug);
  return NextResponse.json(updated);
}
