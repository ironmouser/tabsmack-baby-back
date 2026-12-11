import "server-only";

import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { groups, groupMembers } from "@/db/schema";

export interface GroupMemberSummary {
  id: number;
  groupId: number;
  firstName: string;
  phone: string;
  cashPaymentCount: number;
}

export interface GroupWithMembers {
  id: number;
  name: string;
  members: GroupMemberSummary[];
}

/**
 * Loads all saved groups and their members for a given owner user ID.
 */
export async function getUserGroupsWithMembers(
  ownerId: number
): Promise<GroupWithMembers[]> {
  const userGroups = await db
    .select({
      id: groups.id,
      name: groups.name,
    })
    .from(groups)
    .where(eq(groups.ownerId, ownerId))
    .orderBy(desc(groups.id));

  if (userGroups.length === 0) {
    return [];
  }

  const groupIds = userGroups.map((g) => g.id);
  const members = await db
    .select({
      id: groupMembers.id,
      groupId: groupMembers.groupId,
      firstName: groupMembers.firstName,
      phone: groupMembers.phone,
      cashPaymentCount: groupMembers.cashPaymentCount,
    })
    .from(groupMembers)
    .where(inArray(groupMembers.groupId, groupIds))
    .orderBy(asc(groupMembers.id));

  const byGroup = new Map<number, GroupMemberSummary[]>();
  for (const member of members) {
    const list = byGroup.get(member.groupId) ?? [];
    list.push(member);
    byGroup.set(member.groupId, list);
  }

  return userGroups.map((g) => ({
    id: g.id,
    name: g.name,
    members: byGroup.get(g.id) ?? [],
  }));
}
