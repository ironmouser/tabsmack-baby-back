import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  receipts,
  receiptDiners,
  banterEvents,
  itemClaims,
  lineItems,
  roastAmmo,
  roasts,
} from "@/db/schema";
import { getPersonaServerById } from "@/lib/personas-server";
import { moderateRoastSubmission } from "@/lib/moderation";
import { checkRateLimit } from "@/lib/rate-limit";
import { generateClapBackMicDrop } from "@/lib/receipt-ocr";
import { formatUserAmmoLines } from "@/lib/roast-variety";
import { normalizeLocale } from "@/lib/i18n";
import { publishTableEvent } from "@/lib/sse-bus";

const ClapBackSchema = z.object({
  dinerId: z.number().int().positive(),
  content: z.string().trim().min(1).max(140),
  roastId: z.string().uuid().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const rl = checkRateLimit(req, {
    keyPrefix: "receipts:clapback",
    limit: 10,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { slug } = await context.params;
  const body = await req.json();
  const parsed = ClapBackSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Clap back must be 1-140 characters" },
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

  const [diner] = await db
    .select()
    .from(receiptDiners)
    .where(
      and(
        eq(receiptDiners.id, parsed.data.dinerId),
        eq(receiptDiners.receiptId, receipt.id)
      )
    )
    .limit(1);

  if (!diner) {
    return NextResponse.json({ error: "Diner not found" }, { status: 404 });
  }

  if (diner.clapBackUsed) {
    return NextResponse.json(
      { error: "You already used your 1-turn Clap Back" },
      { status: 409 }
    );
  }

  // Resolve target roast round (explicit roastId if tapped on a specific accordion card,
  // otherwise the newest ready round for this session, or null for free tables)
  const [targetRoast] = parsed.data.roastId
    ? await db
        .select()
        .from(roasts)
        .where(
          and(
            eq(roasts.id, parsed.data.roastId),
            eq(roasts.sessionId, receipt.id)
          )
        )
        .limit(1)
    : await db
        .select()
        .from(roasts)
        .where(
          and(eq(roasts.sessionId, receipt.id), eq(roasts.status, "ready"))
        )
        .orderBy(desc(roasts.roundNumber))
        .limit(1);

  if (parsed.data.roastId && !targetRoast) {
    return NextResponse.json(
      { error: "Target roast round not found" },
      { status: 404 }
    );
  }

  const locale = normalizeLocale(targetRoast?.locale ?? receipt.locale);
  const isUpgraded = Boolean(targetRoast) || receipt.tier !== "free";
  const effectivePersonaId = targetRoast
    ? targetRoast.personaId
    : isUpgraded
      ? receipt.selectedPersona
      : null;
  const effectiveSmackLevel = targetRoast
    ? targetRoast.smackLevel
    : receipt.smackLevel;
  const effectiveExplicitMode = targetRoast
    ? targetRoast.explicitMode
    : isUpgraded && receipt.explicitMode;
  const effectiveRoastScript = targetRoast
    ? (targetRoast.script ?? null)
    : (receipt.roastScript ?? null);

  // Instant moderation check on the 140-char Clap Back defense before generating Mic Drop.
  const moderation = await moderateRoastSubmission({
    sessionId: receipt.id,
    actorKey: `diner-${diner.id}`,
    text: parsed.data.content,
    maxLength: 140,
    language: locale,
    explicitMode: effectiveExplicitMode,
  });

  if (!moderation.allowed) {
    return NextResponse.json({
      allowed: false,
      tier: moderation.tier,
      memeUrl: moderation.memeUrl,
      message: moderation.message,
    });
  }

  const persona =
    isUpgraded && effectivePersonaId
      ? getPersonaServerById(effectivePersonaId, locale)
      : null;

  const [claimedRows, recentMicDropRows, ammoRows, allDiners] = await Promise.all([
    db
      .select({
        name: lineItems.name,
        priceCents: lineItems.priceCents,
      })
      .from(itemClaims)
      .innerJoin(lineItems, eq(itemClaims.lineItemId, lineItems.id))
      .where(eq(itemClaims.dinerId, diner.id)),
    db
      .select({ content: banterEvents.content })
      .from(banterEvents)
      .where(eq(banterEvents.type, "mic_drop"))
      .orderBy(desc(banterEvents.createdAt), desc(banterEvents.id))
      .limit(12),
    db
      .select({
        scope: roastAmmo.scope,
        targetDinerId: roastAmmo.targetDinerId,
        text: roastAmmo.text,
      })
      .from(roastAmmo)
      .where(eq(roastAmmo.sessionId, receipt.id)),
    db
      .select({ id: receiptDiners.id, firstName: receiptDiners.firstName })
      .from(receiptDiners)
      .where(eq(receiptDiners.receiptId, receipt.id)),
  ]);

  const dinerNameById = new Map(allDiners.map((d) => [d.id, d.firstName]));
  const relevantAmmo = ammoRows.filter(
    (a) => a.scope === "table" || a.targetDinerId === diner.id
  );
  const userAmmoLines = formatUserAmmoLines({
    ammoRows: relevantAmmo,
    dinerNameById,
    locale,
  });

  const claimedItems = claimedRows.map(
    (item) => `${item.name} ($${(item.priceCents / 100).toFixed(2)})`
  );

  const micDrop = await generateClapBackMicDrop({
    dinerName: diner.firstName,
    defenseText: moderation.normalized,
    smackLevel: effectiveSmackLevel,
    locale,
    explicitMode: effectiveExplicitMode,
    personaId: effectivePersonaId,
    restaurantName: receipt.restaurantName,
    claimedItems,
    paymentMethod: diner.paymentMethod,
    paymentStatus: diner.paymentStatus,
    tableRoastSnippet: effectiveRoastScript,
    recentMicDrops: recentMicDropRows.map((r) => r.content),
    userAmmoLines,
  });

  const scopedRoastId = targetRoast?.id ?? null;

  await db.transaction(async (tx) => {
    await tx
      .update(receiptDiners)
      .set({ clapBackUsed: true })
      .where(eq(receiptDiners.id, diner.id));

    await tx.insert(banterEvents).values([
      {
        receiptId: receipt.id,
        roastId: scopedRoastId,
        type: "clap_back",
        authorName: diner.firstName,
        content: moderation.normalized,
      },
      {
        receiptId: receipt.id,
        roastId: scopedRoastId,
        type: "mic_drop",
        authorName: persona?.name ?? "TabSmack AI",
        content: micDrop,
      },
    ]);
  });

  publishTableEvent(slug, "banter_posted");
  return NextResponse.json({ ok: true, roastId: scopedRoastId }, { status: 201 });
}
