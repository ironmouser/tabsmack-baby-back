import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { getSession } from "@/lib/auth";

const PaymentHandlesSchema = z.object({
  venmoHandle: z.string().trim().max(40).nullable().optional(),
  cashappHandle: z.string().trim().max(40).nullable().optional(),
  zelleContact: z.string().trim().max(80).nullable().optional(),
});

function normalizeHandle(
  value: string | null | undefined,
  stripPrefix: string
): string | null {
  if (!value) return null;
  const trimmed = value.trim().replace(new RegExp(`^\\${stripPrefix}+`), "");
  return trimmed.length > 0 ? trimmed : null;
}

async function resolveUserId(): Promise<number | null> {
  const { session } = await getSession();
  if (session) return session.user.id;

  const cookieStore = await cookies();
  const rawId = cookieStore.get("tabsmack_user_id")?.value;
  if (rawId && /^\d+$/.test(rawId)) {
    return Number(rawId);
  }
  return null;
}

export async function GET() {
  const userId = await resolveUserId();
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
  const userId = await resolveUserId();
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

  const venmoHandle = normalizeHandle(parsed.data.venmoHandle, "@");
  const cashappHandle = normalizeHandle(parsed.data.cashappHandle, "$");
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
