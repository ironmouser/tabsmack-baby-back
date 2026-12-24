import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  receipts,
  receiptDiners,
  groups,
  lineItems,
  banterEvents,
  roastAmmo,
  roasts,
} from "@/db/schema";
import { getReceiptStateBySlug } from "@/lib/receipt-data";
import { generateTableRoast } from "@/lib/receipt-ocr";
import { formatUserAmmoLines } from "@/lib/roast-variety";
import { resolveRequestUserId } from "@/lib/auth";
import { normalizeLocale } from "@/lib/i18n";
import { resolveServerLocale } from "@/lib/i18n-server";
import { publishTableEvent } from "@/lib/sse-bus";

const PatchItemSchema = z.object({
  name: z.string().trim().min(1).max(80),
  priceCents: z.number().int().min(0).max(10_000_000),
});

const PatchReceiptSchema = z.object({
  tipPercent: z.number().int().min(0).max(100).optional(),
  splitMode: z.enum(["itemized", "even"]).optional(),
  smackLevel: z.number().int().min(1).max(4).optional(),
  locale: z.enum(["en", "es"]).optional(),
  groupName: z.string().trim().min(1).max(60).optional(),
  items: z.array(PatchItemSchema).min(1).max(200).optional(),
  taxCents: z.number().int().min(0).max(10_000_000).optional(),
  surchargeCents: z.number().int().min(0).max(10_000_000).optional(),
  discountCents: z.number().int().min(0).max(10_000_000).optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const viewerLocale = await resolveServerLocale();
  const state = await getReceiptStateBySlug(slug, viewerLocale);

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

  const {
    tipPercent,
    splitMode,
    smackLevel,
    locale,
    groupName,
    items: editedItems,
    taxCents,
    surchargeCents,
    discountCents,
  } = parsed.data;

  const isEditingLinesOrTotals =
    editedItems !== undefined ||
    taxCents !== undefined ||
    surchargeCents !== undefined ||
    discountCents !== undefined;

  if (isEditingLinesOrTotals) {
    const callerUserId = await resolveRequestUserId();
    if (callerUserId === null || callerUserId !== receipt.ownerId) {
      return NextResponse.json(
        { error: "Only the host can edit receipt items or totals" },
        { status: 403 }
      );
    }
  }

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

  const currentLocale = normalizeLocale(receipt.locale);
  const nextLocale = locale ?? currentLocale;
  const nextSplitMode = splitMode ?? receipt.splitMode;
  const nextSmackLevel = smackLevel ?? receipt.smackLevel;
  const nextTipPercent = tipPercent ?? receipt.tipPercent;

  const roastNeedsRegen =
    (splitMode !== undefined && splitMode !== receipt.splitMode) ||
    (smackLevel !== undefined && smackLevel !== receipt.smackLevel) ||
    (locale !== undefined && locale !== currentLocale);

  const nextSubtotalCents = editedItems
    ? editedItems.reduce((sum, item) => sum + item.priceCents, 0)
    : receipt.subtotalCents;
  const nextTaxCents = taxCents ?? receipt.taxCents;
  const nextSurchargeCents = surchargeCents ?? receipt.surchargeCents;
  const nextDiscountCents = discountCents ?? receipt.discountCents;

  await db.transaction(async (tx) => {
    if (editedItems) {
      await tx.delete(lineItems).where(eq(lineItems.receiptId, receipt.id));
      await tx.insert(lineItems).values(
        editedItems.map((item) => ({
          receiptId: receipt.id,
          name: item.name,
          priceCents: item.priceCents,
          isSharedEvenly: false,
        }))
      );
    }

    await tx
      .update(receipts)
      .set({
        subtotalCents: nextSubtotalCents,
        taxCents: nextTaxCents,
        surchargeCents: nextSurchargeCents,
        discountCents: nextDiscountCents,
        tipPercent: nextTipPercent,
        splitMode: nextSplitMode,
        smackLevel: nextSmackLevel,
        locale: nextLocale,
        groupId: nextGroupId,
        ...(roastNeedsRegen && receipt.tier !== "free"
          ? {
              roastScript: null,
              roastAudioUrl: null,
              roastAlignmentJson: null,
            }
          : {}),
      })
      .where(eq(receipts.id, receipt.id));

    if (
      (smackLevel !== undefined && smackLevel !== receipt.smackLevel) ||
      (locale !== undefined && locale !== currentLocale)
    ) {
      await tx
        .update(roasts)
        .set({
          smackLevel: nextSmackLevel,
          locale: nextLocale,
          updatedAt: new Date(),
        })
        .where(
          and(eq(roasts.sessionId, receipt.id), eq(roasts.status, "generating"))
        );
    }
  });

  if (roastNeedsRegen) {
    const [items, diners, ammoRows] = await Promise.all([
      db
        .select()
        .from(lineItems)
        .where(eq(lineItems.receiptId, receipt.id))
        .orderBy(asc(lineItems.id)),
      db
        .select({ id: receiptDiners.id, firstName: receiptDiners.firstName })
        .from(receiptDiners)
        .where(eq(receiptDiners.receiptId, receipt.id)),
      db
        .select({
          scope: roastAmmo.scope,
          targetDinerId: roastAmmo.targetDinerId,
          text: roastAmmo.text,
        })
        .from(roastAmmo)
        .where(eq(roastAmmo.sessionId, receipt.id))
        .orderBy(asc(roastAmmo.createdAt)),
    ]);

    const tableAmmoRows = ammoRows.filter((a) => a.scope === "table");
    const dinerNameById = new Map(diners.map((d) => [d.id, d.firstName]));
    const userAmmoLines = formatUserAmmoLines({
      ammoRows: tableAmmoRows,
      dinerNameById,
      locale: nextLocale,
    });

    let roastContent: string;
    try {
      roastContent = await generateTableRoast({
        restaurantName: receipt.restaurantName,
        items: items.map((i) => ({
          name: i.name,
          priceCents: i.priceCents,
        })),
        subtotalCents: nextSubtotalCents,
        splitMode: nextSplitMode,
        smackLevel: nextSmackLevel,
        locale: nextLocale,
        explicitMode: receipt.tier !== "free" && receipt.explicitMode,
        personaId: receipt.tier !== "free" ? receipt.selectedPersona : null,
        userAmmoLines,
      });
    } catch {
      roastContent =
        nextLocale === "es"
          ? `Bienvenidos a ${receipt.restaurantName}. A ver a quién le da amnesia de repente con la última ronda.`
          : `Welcome to ${receipt.restaurantName}. Time to see who suddenly develops amnesia about that last round.`;
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(banterEvents)
        .where(
          and(
            eq(banterEvents.receiptId, receipt.id),
            eq(banterEvents.type, "table_roast"),
            eq(banterEvents.authorName, "TabSmack AI")
          )
        );
      await tx.insert(banterEvents).values({
        receiptId: receipt.id,
        type: "table_roast",
        authorName: "TabSmack AI",
        content: roastContent,
      });
    });
    publishTableEvent(slug, "banter_posted");
  }

  publishTableEvent(slug, "claim_toggled");

  const viewerLocale = await resolveServerLocale();
  const updated = await getReceiptStateBySlug(slug, viewerLocale);
  return NextResponse.json(updated);
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const callerUserId = await resolveRequestUserId();

  if (callerUserId === null) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [receipt] = await db
    .select({ id: receipts.id, ownerId: receipts.ownerId })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  if (receipt.ownerId !== callerUserId) {
    return NextResponse.json(
      { error: "Only the host can delete this receipt" },
      { status: 403 }
    );
  }

  await db
    .delete(receipts)
    .where(and(eq(receipts.id, receipt.id), eq(receipts.ownerId, callerUserId)));

  return NextResponse.json({ ok: true });
}
