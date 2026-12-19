import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { banterEvents } from "@/db/schema";
import { getReceiptStateBySlug } from "@/lib/receipt-data";
import { generateUnclaimedInterrogation } from "@/lib/receipt-ocr";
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

  const interrogation = await generateUnclaimedInterrogation({
    unclaimedItems,
    smackLevel: state.receipt.smackLevel,
    locale: state.receipt.locale,
    explicitMode: state.receipt.tier !== "free" && state.receipt.explicitMode,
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
