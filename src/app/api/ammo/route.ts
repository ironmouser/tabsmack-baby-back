import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, count, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { receiptDiners, receipts, roastAmmo, roasts } from "@/db/schema";
import {
  AMMO_GUEST_COOKIE_NAME,
  setSignedAmmoGuestCookie,
  verifySignedCookieValue,
} from "@/lib/auth";
import { normalizeLocale } from "@/lib/i18n";
import {
  AMMO_PER_DINER_LIMIT,
  DUPLICATE_AMMO_HINT,
  moderateRoastSubmission,
  QUOTA_MEME_RESPONSE,
} from "@/lib/moderation";
import { checkRateLimit } from "@/lib/rate-limit";
import { publishTableEvent } from "@/lib/sse-bus";

const AmmoPostSchema = z.object({
  sessionId: z.number().int().positive(),
  dinerId: z.number().int().positive().nullable().optional(),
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

function resolveOrCreateServerGuestId(req: NextRequest): {
  guestId: string;
  isNew: boolean;
} {
  const raw = req.cookies.get(AMMO_GUEST_COOKIE_NAME)?.value;
  const verified = verifySignedCookieValue(raw);
  if (verified && /^[a-zA-Z0-9-]{8,64}$/.test(verified)) {
    return { guestId: verified, isNew: false };
  }
  return { guestId: crypto.randomUUID().slice(0, 16), isNew: true };
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const sessionId = Number(searchParams.get("sessionId"));
    const dinerIdRaw = searchParams.get("dinerId");
    const dinerId =
      dinerIdRaw && /^\d+$/.test(dinerIdRaw) ? Number(dinerIdRaw) : null;

    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      return NextResponse.json({ count: 0, limit: AMMO_PER_DINER_LIMIT });
    }

    const guestInfo = dinerId ? null : resolveOrCreateServerGuestId(req);
    const used = await countSubmitterAmmo({
      sessionId,
      dinerId,
      guestId: guestInfo?.guestId ?? null,
    });

    const res = NextResponse.json({ count: used, limit: AMMO_PER_DINER_LIMIT });
    if (guestInfo?.isNew) {
      setSignedAmmoGuestCookie(res, guestInfo.guestId);
    }
    return res;
  } catch (error) {
    console.error("[GET /api/ammo] Error:", error);
    return NextResponse.json({ count: 0, limit: AMMO_PER_DINER_LIMIT });
  }
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(req, {
    keyPrefix: "ammo:post",
    limit: 20,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many ammo submissions. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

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
      targetDinerId,
      scope,
      text,
      isAnonymous,
      language,
    } = parsed.data;
    const locale = normalizeLocale(language);

    const [receipt] = await db
      .select({
        id: receipts.id,
        slug: receipts.slug,
        tier: receipts.tier,
        explicitMode: receipts.explicitMode,
      })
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

    // Server-issued signed HTTP-only cookie prevents spoofing guestId.
    const guestInfo = verifiedDinerId ? null : resolveOrCreateServerGuestId(req);
    const resolvedGuestId = guestInfo?.guestId ?? null;
    const withGuestCookie = (res: NextResponse) => {
      if (guestInfo?.isNew) {
        setSignedAmmoGuestCookie(res, guestInfo.guestId);
      }
      return res;
    };

    // 1. Per-diner quota check (3 approved ammo per diner/guest; no table-wide cap)
    const dinerAmmoUsed = await countSubmitterAmmo({
      sessionId: receipt.id,
      dinerId: verifiedDinerId,
      guestId: resolvedGuestId,
    });

    if (dinerAmmoUsed >= AMMO_PER_DINER_LIMIT) {
      const quota = QUOTA_MEME_RESPONSE[locale];
      return withGuestCookie(
        NextResponse.json({
          allowed: false,
          tier: "quota",
          memeUrl: quota.memeUrl,
          message: quota.message,
          dinerAmmoCount: dinerAmmoUsed,
        })
      );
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
          return withGuestCookie(
            NextResponse.json(
              { error: "Target diner not found" },
              { status: 404 }
            )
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
      return withGuestCookie(
        NextResponse.json({
          allowed: false,
          tier: "plain",
          message: DUPLICATE_AMMO_HINT[locale],
        })
      );
    }

    const actorKey = verifiedDinerId
      ? `diner-${verifiedDinerId}`
      : `guest-${resolvedGuestId}`;

    const [latestRoast] = await db
      .select({ explicitMode: roasts.explicitMode })
      .from(roasts)
      .where(eq(roasts.sessionId, receipt.id))
      .orderBy(desc(roasts.roundNumber))
      .limit(1);

    const effectiveExplicitMode = latestRoast
      ? latestRoast.explicitMode
      : receipt.tier !== "free" && receipt.explicitMode;

    // 3. Layer 1 pre-filter + Layer 2 scope-first LLM allowlist
    const moderation = await moderateRoastSubmission({
      sessionId: receipt.id,
      actorKey,
      text,
      maxLength: 80,
      language: locale,
      explicitMode: effectiveExplicitMode,
    });

    if (!moderation.allowed) {
      return withGuestCookie(
        NextResponse.json({
          allowed: false,
          tier: moderation.tier,
          memeUrl: moderation.memeUrl,
          message: moderation.message,
        })
      );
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

    return withGuestCookie(
      NextResponse.json({
        allowed: true,
        ammoCount,
        dinerAmmoCount: dinerAmmoUsed + 1,
      })
    );
  } catch (error) {
    console.error("[POST /api/ammo] Error:", error);
    return NextResponse.json(
      { error: "Failed to submit roast ammo" },
      { status: 500 }
    );
  }
}
