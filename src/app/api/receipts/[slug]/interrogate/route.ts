import { asc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { banterEvents, roastAmmo } from "@/db/schema";
import { normalizeLocale } from "@/lib/i18n";
import { getReceiptStateBySlug } from "@/lib/receipt-data";
import { generateUnclaimedInterrogation } from "@/lib/receipt-ocr";
import { formatUserAmmoLines } from "@/lib/roast-variety";
import { checkRateLimit } from "@/lib/rate-limit";
import { publishTableEvent } from "@/lib/sse-bus";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const rl = checkRateLimit(req, {
    keyPrefix: "receipts:interrogate",
    limit: 10,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many interrogation requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { slug } = await context.params;
  const state = await getReceiptStateBySlug(slug);

  if (!state) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  const unclaimedIds = new Set(state.split.unclaimedItemIds);
  const unclaimedItems = state.items.filter((item) => unclaimedIds.has(item.id));

  if (unclaimedItems.length === 0) {
    return NextResponse.json(
      { error: "No unclaimed items remain" },
      { status: 400 }
    );
  }

  const locale = normalizeLocale(state.receipt.locale);
  const ammoRows = await db
    .select({
      scope: roastAmmo.scope,
      targetDinerId: roastAmmo.targetDinerId,
      text: roastAmmo.text,
    })
    .from(roastAmmo)
    .where(eq(roastAmmo.sessionId, state.receipt.id))
    .orderBy(asc(roastAmmo.createdAt));

  const tableAmmoRows = ammoRows.filter((a) => a.scope === "table");
  const dinerNameById = new Map(state.diners.map((d) => [d.id, d.firstName]));
  const userAmmoLines = formatUserAmmoLines({
    ammoRows: tableAmmoRows,
    dinerNameById,
    locale,
  });

  const interrogation = await generateUnclaimedInterrogation({
    unclaimedItems,
    smackLevel: state.receipt.smackLevel,
    locale,
    explicitMode: state.receipt.tier !== "free" && state.receipt.explicitMode,
    personaId:
      state.receipt.tier !== "free" ? state.receipt.selectedPersona : null,
    userAmmoLines,
  });

  const [event] = await db
    .insert(banterEvents)
    .values({
      receiptId: state.receipt.id,
      type: "unclaimed_interrogation",
      authorName: "TabSmack AI",
      content: interrogation,
    })
    .returning();

  publishTableEvent(slug, "banter_posted");
  return NextResponse.json({ event }, { status: 201 });
}
