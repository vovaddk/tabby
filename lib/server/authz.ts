import { and, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db/client";
import { groups, memberships } from "@/db/schema";
import { AppError } from "./errors";

/**
 * Loads a group only if `userId` belongs to it. Non-members get the same
 * "not found" as a missing group, so group ids cannot be probed.
 */
export async function requireMembership(db: DB, groupId: string, userId: string) {
  const [row] = await db
    .select({ group: groups })
    .from(memberships)
    .innerJoin(groups, eq(groups.id, memberships.groupId))
    .where(and(eq(memberships.groupId, groupId), eq(memberships.userId, userId)))
    .limit(1);
  if (!row) throw new AppError("not_found", "Group not found");
  return row.group;
}

/** Ensures every id in `userIds` is a current member of the group. */
export async function assertAllMembers(db: DB, groupId: string, userIds: readonly string[]) {
  const unique = [...new Set(userIds)];
  const rows = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.groupId, groupId), inArray(memberships.userId, unique)));
  if (rows.length !== unique.length) {
    throw new AppError("invalid", "Everyone involved must be a member of the group");
  }
}
