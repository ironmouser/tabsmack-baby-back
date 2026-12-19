import { NextRequest, NextResponse } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { receiptDiners, receipts, roastAmmo } from "@/db/schema";
import { normalizeLocale } from "@/lib/i18n";
import {
  AMMO_PER_DINER_LIMIT,
  DUPLICATE_AMMO_HINT,
  moderateRoastSubmission,
  QUOTA_MEME_RESPONSE,
} from "@/lib/moderation";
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

async function countSubmitterAmmo(params: {
  sessionId: number;
  dinerId: number | null;
  guestId: string | null;
}): Promise<number> {
  if (params.dinerId !== null) {
    const [row] = await db
      .select({ value: count() })
      .from(roastAmmo)
      .where(
        and(
          eq(roastAmmo.sessionId, params.sessionId),
          eq(roastAmmo.submittedByDinerId, params.dinerId)
        )
      );
    return Number(row?.value ?? 0);
  }
  if (params.guestId) {
    const [row] = await db
      .select({ value: count() })
      .from(roastAmmo)
      .where(
        and(
          eq(roastAmmo.sessionId, params.sessionId),
          eq(roastAmmo.submittedByGuestId, params.guestId)
        )
      );
    return Number(row?.value ?? 0);
  }
  return 0;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const sessionId = Number(searchParams.get("sessionId"));
    const dinerIdRaw = searchParams.get("dinerId");
    const dinerId = dinerIdRaw && /^\d+$/.test(dinerIdRaw) ? Number(dinerIdRaw) : null;
    const guestId = searchParams.get("guestId")?.trim() || null;

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return NextResponse.json({ count: 0, limit: AMMO_PER_DINER_LIMIT });
    }

    const used = await countSubmitterAmmo({ sessionId, dinerId, guestId });
    return NextResponse.json({ count: used, limit: AMMO_PER_DINER_LIMIT });
  } catch (error) {
    console.error("[GET /api/ammo] Error:", error);
    return NextResponse.json({ count: 0, limit: AMMO_PER_DINER_LIMIT });
  }
}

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

    const resolvedGuestId = verifiedDinerId ? null : (guestId ?? "anonymous");

    // 1. Per-diner quota check (3 approved ammo per diner/guest; no table-wide cap)
    const dinerAmmoUsed = await countSubmitterAmmo({
      sessionId: receipt.id,
      dinerId: verifiedDinerId,
      guestId: resolvedGuestId,
    });

    if (dinerAmmoUsed >= AMMO_PER_DINER_LIMIT) {
      const quota = QUOTA_MEME_RESPONSE[locale];
      return NextResponse.json({
        allowed: false,
        tier: "quota",
        memeUrl: quota.memeUrl,
        message: quota.message,
        dinerAmmoCount: dinerAmmoUsed,
      });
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

    // 2. Duplicate check within the same session (Layer 1, zero LLM cost, no strike)
    const existingRows = await db
      .select({ text: roastAmmo.text })
      .from(roastAmmo)
      .where(eq(roastAmmo.sessionId, receipt.id));

    const candidateLower = text.trim().toLowerCase();
    if (
      candidateLower &&
      existingRows.some((r) => r.text.trim().toLowerCase() === candidateLower)
    ) {
      return NextResponse.json({
        allowed: false,
        tier: "plain",
        message: DUPLICATE_AMMO_HINT[locale],
      });
    }

    const actorKey = verifiedDinerId
      ? `diner-${verifiedDinerId}`
      : `guest-${resolvedGuestId}`;

    // 3. Layer 1 pre-filter + Layer 2 scope-first LLM allowlist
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

    const cleanText = moderation.normalized.slice(0, 80);

    await db.insert(roastAmmo).values({
      sessionId: receipt.id,
      submittedByDinerId: verifiedDinerId,
      submittedByGuestId: resolvedGuestId,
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
      dinerAmmoCount: dinerAmmoUsed + 1,
    });
  } catch (error) {
    console.error("[POST /api/ammo] Error:", error);
    return NextResponse.json(
      { error: "Failed to submit roast ammo" },
      { status: 500 }
    );
  }
}
