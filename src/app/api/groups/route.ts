import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { groups } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { getUserGroupsWithMembers } from "@/lib/groups-data";

const CreateGroupSchema = z.object({
  name: z.string().trim().min(1).max(60),
});

export async function GET() {
  const { session } = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const data = await getUserGroupsWithMembers(session.user.id);
  return NextResponse.json({ groups: data });
}

export async function POST(req: NextRequest) {
  const { session } = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = CreateGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Group name is required (1-60 characters)" },
      { status: 400 }
    );
  }

  const [existing] = await db
    .select({ id: groups.id, name: groups.name })
    .from(groups)
    .where(
      and(
        eq(groups.ownerId, session.user.id),
        eq(groups.name, parsed.data.name)
      )
    )
    .limit(1);

  if (existing) {
    return NextResponse.json(
      { group: { id: existing.id, name: existing.name, members: [] } },
      { status: 200 }
    );
  }

  const [created] = await db
    .insert(groups)
    .values({
      ownerId: session.user.id,
      name: parsed.data.name,
    })
    .returning({ id: groups.id, name: groups.name });

  return NextResponse.json(
    { group: { id: created.id, name: created.name, members: [] } },
    { status: 201 }
  );
}
