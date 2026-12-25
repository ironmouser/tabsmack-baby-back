import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { resolveRequestUserId } from "@/lib/auth";

const PaymentHandlesSchema = z.object({
  venmoHandle: z.string().trim().max(120).nullable().optional(),
  cashappHandle: z.string().trim().max(120).nullable().optional(),
  zelleContact: z.string().trim().max(80).nullable().optional(),
});

function normalizeVenmoHandle(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:account\.)?venmo\.com\/(?:u\/)?/i, "")
    .replace(/^(?:www\.)?(?:account\.)?venmo\.com\/(?:u\/)?/i, "")
    .split(/[/?#]/)[0]
    ?.replace(/^@+/, "")
    .trim();
  return cleaned && cleaned.length > 0 ? cleaned.slice(0, 40) : null;
}

function normalizeCashAppHandle(
  value: string | null | undefined
): string | null {
  if (!value) return null;
  const cleaned = value
    .trim()
    .replace(/^https?:\/\/(?:www\.)?cash\.app\//i, "")
    .replace(/^(?:www\.)?cash\.app\//i, "")
    .split(/[/?#]/)[0]
    ?.replace(/^\$+|@+/g, "")
    .trim();
  return cleaned && cleaned.length > 0 ? cleaned.slice(0, 40) : null;
}

export async function GET() {
  const userId = await resolveRequestUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [user] = await db
    .select({
      venmoHandle: users.venmoHandle,
      cashappHandle: users.cashappHandle,
      zelleContact: users.zelleContact,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return NextResponse.json({
    venmoHandle: user?.venmoHandle ?? null,
    cashappHandle: user?.cashappHandle ?? null,
    zelleContact: user?.zelleContact ?? null,
  });
}

export async function PATCH(req: NextRequest) {
  const userId = await resolveRequestUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = PaymentHandlesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payment handle values" },
      { status: 400 }
    );
  }

  const venmoHandle = normalizeVenmoHandle(parsed.data.venmoHandle);
  const cashappHandle = normalizeCashAppHandle(parsed.data.cashappHandle);
  const zelleContact =
    parsed.data.zelleContact && parsed.data.zelleContact.trim().length > 0
      ? parsed.data.zelleContact.trim()
      : null;

  const [updated] = await db
    .update(users)
    .set({
      venmoHandle,
      cashappHandle,
      zelleContact,
    })
    .where(eq(users.id, userId))
    .returning({
      venmoHandle: users.venmoHandle,
      cashappHandle: users.cashappHandle,
      zelleContact: users.zelleContact,
    });

  return NextResponse.json(updated);
}
