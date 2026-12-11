import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { groups, groupMembers } from "@/db/schema";
import { getSession } from "@/lib/auth";

const AddMemberSchema = z.object({
  firstName: z.string().trim().min(1).max(32),
  phone: z.string().trim().max(24).optional().default(""),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ groupId: string }> }
) {
  const { session } = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { groupId: rawGroupId } = await context.params;
  const groupId = Number(rawGroupId);
  if (!Number.isInteger(groupId) || groupId <= 0) {
    return NextResponse.json({ error: "Invalid groupId" }, { status: 400 });
  }

  const body = await req.json();
  const parsed = AddMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid first name is required" },
      { status: 400 }
    );
  }

  const [group] = await db
    .select({ id: groups.id })
    .from(groups)
    .where(and(eq(groups.id, groupId), eq(groups.ownerId, session.user.id)))
    .limit(1);

  if (!group) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }

  const [member] = await db
    .insert(groupMembers)
    .values({
      groupId: group.id,
      firstName: parsed.data.firstName,
      phone: parsed.data.phone,
    })
    .returning({
      id: groupMembers.id,
      groupId: groupMembers.groupId,
      firstName: groupMembers.firstName,
      phone: groupMembers.phone,
      cashPaymentCount: groupMembers.cashPaymentCount,
    });

  return NextResponse.json({ member }, { status: 201 });
}
