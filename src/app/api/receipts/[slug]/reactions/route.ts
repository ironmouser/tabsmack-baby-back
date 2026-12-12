import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  banterEvents,
  banterReactions,
  receiptDiners,
  receipts,
} from "@/db/schema";
import { publishTableEvent } from "@/lib/sse-bus";

const ALLOWED_EMOJIS = ["💀", "🔥", "😂", "🧢"] as const;

const ToggleReactionSchema = z.object({
  banterEventId: z.number().int().positive(),
  dinerId: z.number().int().positive(),
  emoji: z.enum(ALLOWED_EMOJIS),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = ToggleReactionSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid reaction payload" },
      { status: 400 }
    );
  }

  const [receipt] = await db
    .select({ id: receipts.id })
    .from(receipts)
    .where(eq(receipts.slug, slug))
    .limit(1);

  if (!receipt) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }

  const [[event], [diner]] = await Promise.all([
    db
      .select({ id: banterEvents.id })
      .from(banterEvents)
      .where(
        and(
          eq(banterEvents.id, parsed.data.banterEventId),
          eq(banterEvents.receiptId, receipt.id)
        )
      )
      .limit(1),
    db
      .select({ id: receiptDiners.id })
      .from(receiptDiners)
      .where(
        and(
          eq(receiptDiners.id, parsed.data.dinerId),
          eq(receiptDiners.receiptId, receipt.id)
        )
      )
      .limit(1),
  ]);

  if (!event || !diner) {
    return NextResponse.json(
      { error: "Banter message or diner not found on this table" },
      { status: 404 }
    );
  }

  const action = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: banterReactions.id })
      .from(banterReactions)
      .where(
        and(
          eq(banterReactions.banterEventId, event.id),
          eq(banterReactions.dinerId, diner.id),
          eq(banterReactions.emoji, parsed.data.emoji)
        )
      )
      .limit(1);

    if (existing) {
      await tx
        .delete(banterReactions)
        .where(eq(banterReactions.id, existing.id));
      return "removed" as const;
    }

    await tx.insert(banterReactions).values({
      banterEventId: event.id,
      dinerId: diner.id,
      emoji: parsed.data.emoji,
    });
    return "added" as const;
  });

  publishTableEvent(slug, "banter_reacted");
  return NextResponse.json({ ok: true, action });
}
