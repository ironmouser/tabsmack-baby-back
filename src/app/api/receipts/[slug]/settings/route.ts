import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { receiptDiners, receipts, roasts } from "@/db/schema";
import { resolveRequestUserId } from "@/lib/auth";
import { publishTableEvent } from "@/lib/sse-bus";

const PatchSettingsSchema = z
  .object({
    explicitMode: z.boolean().optional(),
    smackLevel: z.number().int().min(1).max(4).optional(),
    splitMode: z.enum(["itemized", "even"]).optional(),
    dinerId: z.number().int().positive().nullable().optional(),
  })
  .refine(
    (val) =>
      val.explicitMode !== undefined ||
      val.smackLevel !== undefined ||
      val.splitMode !== undefined,
    { message: "At least one setting must be provided" }
  );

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
      explicitMode: receipts.explicitMode,
      explicitConfirmedAt: receipts.explicitConfirmedAt,
      smackLevel: receipts.smackLevel,
      splitMode: receipts.splitMode,
    })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  if (parsed.data.explicitMode !== undefined && receipt.tier === "free") {
    return NextResponse.json(
      { error: "After Dark Mode (18+) is only available on upgraded tables" },
      { status: 403 }
    );
  }

  const callerUserId = await resolveRequestUserId();
  const isHost = callerUserId !== null && callerUserId === receipt.ownerId;

  if (parsed.data.splitMode !== undefined && !isHost) {
    return NextResponse.json(
      { error: "Only the table host can change split mode" },
      { status: 403 }
    );
  }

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

  const nextExplicitMode = parsed.data.explicitMode ?? receipt.explicitMode;
  const nextExplicitConfirmedAt =
    parsed.data.explicitMode === true && !receipt.explicitMode
      ? new Date()
      : nextExplicitMode && !receipt.explicitConfirmedAt
        ? new Date()
        : receipt.explicitConfirmedAt;
  const nextSmackLevel = parsed.data.smackLevel ?? receipt.smackLevel;
  const nextSplitMode = parsed.data.splitMode ?? receipt.splitMode;
  const roastChanged =
    nextExplicitMode !== receipt.explicitMode ||
    nextSmackLevel !== receipt.smackLevel;
  const shouldInvalidateUpgradeCache =
    receipt.tier !== "free" && roastChanged;

  await db
    .update(receipts)
    .set({
      explicitMode: nextExplicitMode,
      ...(nextExplicitConfirmedAt
        ? { explicitConfirmedAt: nextExplicitConfirmedAt }
        : {}),
      smackLevel: nextSmackLevel,
      splitMode: nextSplitMode,
      ...(shouldInvalidateUpgradeCache
        ? {
            roastScript: null,
            roastAudioUrl: null,
            roastAlignmentJson: null,
          }
        : {}),
    })
    .where(eq(receipts.id, receipt.id));

  if (roastChanged) {
    await db
      .update(roasts)
      .set({
        explicitMode: nextExplicitMode,
        explicitConfirmedAt: nextExplicitMode
          ? (nextExplicitConfirmedAt ?? new Date())
          : null,
        smackLevel: nextSmackLevel,
        updatedAt: new Date(),
      })
      .where(
        and(eq(roasts.sessionId, receipt.id), eq(roasts.status, "generating"))
      );
  }

  publishTableEvent(slug, "settings_updated", {
    ...(parsed.data.splitMode !== undefined ? { splitMode: nextSplitMode } : {}),
  });

  return NextResponse.json({
    ok: true,
    explicitMode: nextExplicitMode,
    smackLevel: nextSmackLevel,
    splitMode: nextSplitMode,
    shouldRegenerateAudio:
      receipt.tier === "audio_upgrade" && roastChanged,
  });
}
