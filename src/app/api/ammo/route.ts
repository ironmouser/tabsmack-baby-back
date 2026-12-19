import { NextRequest, NextResponse } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { receiptDiners, receipts, roastAmmo } from "@/db/schema";
import { normalizeLocale } from "@/lib/i18n";
import { moderateRoastSubmission } from "@/lib/moderation";
import { publishTableEvent } from "@/lib/sse-bus";

const AmmoPostSchema = z.object({
  sessionId: z.number().int().positive(),
  dinerId: z.number().int().positive().nullable().optional(),
  guestId: z.string().trim().min(1).max(64).optional(),
  targetDinerId: z.number().int().positive().nullable().optional(),
  scope: z.enum(["diner", "table"]).default("table"),
  text: z.string(),
  isAnonymous: z.boolean().default(true),
  language: z.enum(["en", "es"]).default("en"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = AmmoPostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid ammo payload" },
        { status: 400 }
      );
    }

    const {
      sessionId,
      dinerId,
      guestId,
      targetDinerId,
      scope,
      text,
      isAnonymous,
      language,
    } = parsed.data;
    const locale = normalizeLocale(language);

    const [receipt] = await db
      .select({ id: receipts.id, slug: receipts.slug })
      .from(receipts)
      .where(eq(receipts.id, sessionId))
      .limit(1);

    if (!receipt) {
      return NextResponse.json(
        { error: "Receipt session not found" },
        { status: 404 }
      );
    }

    let verifiedDinerId: number | null = null;
    if (dinerId) {
      const [submitter] = await db
        .select({ id: receiptDiners.id })
        .from(receiptDiners)
        .where(
          and(
            eq(receiptDiners.id, dinerId),
            eq(receiptDiners.receiptId, receipt.id)
          )
        )
        .limit(1);
      if (!submitter) {
        return NextResponse.json({ error: "Diner not found" }, { status: 404 });
      }
      verifiedDinerId = submitter.id;
    }

    let verifiedTargetId: number | null = null;
    let resolvedScope: "diner" | "table" = scope;
    if (resolvedScope === "diner") {
      if (!targetDinerId) {
        resolvedScope = "table";
      } else {
        const [target] = await db
          .select({ id: receiptDiners.id })
          .from(receiptDiners)
          .where(
            and(
              eq(receiptDiners.id, targetDinerId),
              eq(receiptDiners.receiptId, receipt.id)
            )
          )
          .limit(1);
        if (!target) {
          return NextResponse.json(
            { error: "Target diner not found" },
            { status: 404 }
          );
        }
        verifiedTargetId = target.id;
      }
    }

    const actorKey = verifiedDinerId
      ? `diner-${verifiedDinerId}`
      : `guest-${guestId ?? "anonymous"}`;

    const moderation = await moderateRoastSubmission({
      sessionId: receipt.id,
      actorKey,
      text,
      maxLength: 80,
      language: locale,
    });

    if (!moderation.allowed) {
      return NextResponse.json({
        allowed: false,
        tier: moderation.tier,
        memeUrl: moderation.memeUrl,
        message: moderation.message,
      });
    }

    const cleanText = text.trim().slice(0, 80);

    await db.insert(roastAmmo).values({
      sessionId: receipt.id,
      submittedByDinerId: verifiedDinerId,
      targetDinerId: resolvedScope === "diner" ? verifiedTargetId : null,
      scope: resolvedScope,
      text: cleanText,
      isAnonymous: verifiedDinerId ? isAnonymous : true,
    });

    const [countRow] = await db
      .select({ value: count() })
      .from(roastAmmo)
      .where(eq(roastAmmo.sessionId, receipt.id));

    const ammoCount = Number(countRow?.value ?? 0);

    // Broadcast only the count update (never text or submitter identity).
    publishTableEvent(receipt.slug, "ammo_added");

    return NextResponse.json({
      allowed: true,
      ammoCount,
    });
  } catch (error) {
    console.error("[POST /api/ammo] Error:", error);
    return NextResponse.json(
      { error: "Failed to submit roast ammo" },
      { status: 500 }
    );
  }
}
