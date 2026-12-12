import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { affiliateClicks } from "@/db/schema";

const AffiliateClickSchema = z.object({
  receiptId: z.number().int().positive(),
  cardType: z.enum(["dining_rewards", "rideshare", "cuisine_perk"]),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = AffiliateClickSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid click payload" },
        { status: 400 }
      );
    }

    await db.insert(affiliateClicks).values({
      receiptId: parsed.data.receiptId,
      cardType: parsed.data.cardType,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[POST /api/analytics/affiliate-click] Error:", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
