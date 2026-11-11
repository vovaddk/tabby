import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import {
  activity,
  expenseShares,
  expenses,
  groups,
  invites,
  memberships,
  payments,
  users,
} from "@/db/schema";
import { formatMoney } from "@/lib/money";
import { computeBalances, simplifyDebts, type Balances } from "@/lib/settle";
import type { ExpenseFilters } from "@/lib/validation";
import { hashToken, randomToken } from "./auth";
import { requireMembership } from "./authz";
import { AppError } from "./errors";

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function createGroup(
  db: DB,
  userId: string,
  input: { name: string; currency: string },
) {
  const id = crypto.randomUUID();
  await db.batch([
    db.insert(groups).values({ id, name: input.name, currency: input.currency, createdBy: userId }),
    db.insert(memberships).values({ groupId: id, userId }),
    db.insert(activity).values({ groupId: id, actorId: userId, summary: `created the group` }),
  ]);
  return id;
}

async function loadBalances(db: DB, groupId: string, memberIds: readonly string[]) {
  const [expenseRows, shareRows, paymentRows] = await Promise.all([
    db
      .select({ id: expenses.id, payerId: expenses.payerId, amount: expenses.amount })
      .from(expenses)
      .where(eq(expenses.groupId, groupId)),
    db
      .select({
        expenseId: expenseShares.expenseId,
        userId: expenseShares.userId,
        amount: expenseShares.amount,
      })
      .from(expenseShares)
      .innerJoin(expenses, eq(expenses.id, expenseShares.expenseId))
      .where(eq(expenses.groupId, groupId)),
    db
      .select({ fromId: payments.fromId, toId: payments.toId, amount: payments.amount })
      .from(payments)
      .where(eq(payments.groupId, groupId)),
  ]);
  const sharesByExpense = Map.groupBy(shareRows, (s) => s.expenseId);
  return computeBalances(
    expenseRows.map((e) => ({ ...e, shares: sharesByExpense.get(e.id) ?? [] })),
    paymentRows,
    memberIds,
  );
}

async function memberRows(db: DB, groupId: string) {
  return db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.groupId, groupId))
    .orderBy(asc(users.name));
}

export async function getMemberBalance(db: DB, groupId: string, userId: string) {
  const balances = await loadBalances(db, groupId, [userId]);
  return balances.get(userId) ?? 0;
}

/** Groups the user belongs to, each with the user's own net balance. */
export async function listGroupsForUser(db: DB, userId: string) {
  const rows = await db
    .select({
      id: groups.id,
      name: groups.name,
      currency: groups.currency,
      memberCount: sql<number>`(select count(*) from ${memberships} m where m.group_id = ${groups.id})`,
    })
    .from(memberships)
    .innerJoin(groups, eq(groups.id, memberships.groupId))
    .where(eq(memberships.userId, userId))
    .orderBy(desc(memberships.joinedAt));
  return Promise.all(
    rows.map(async (g) => ({ ...g, balance: await getMemberBalance(db, g.id, userId) })),
  );
}

/** Sums the user's balances per currency; currencies are never mixed. */
export function totalsByCurrency(list: readonly { currency: string; balance: number }[]) {
  const totals = new Map<string, { owed: number; owe: number }>();
  for (const g of list) {
    const t = totals.get(g.currency) ?? { owed: 0, owe: 0 };
    if (g.balance > 0) t.owed += g.balance;
    else t.owe += -g.balance;
    totals.set(g.currency, t);
  }
  return [...totals].map(([currency, t]) => ({ currency, ...t }));
}

async function namesFor(db: DB, ids: Iterable<string>) {
  const list = [...new Set(ids)];
  if (list.length === 0) return new Map<string, string>();
  const rows = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, list));
  return new Map(rows.map((r) => [r.id, r.name]));
}

export async function getGroupOverview(db: DB, groupId: string, userId: string) {
  const group = await requireMembership(db, groupId, userId);
  const members = await memberRows(db, groupId);
  const balances: Balances = await loadBalances(
    db,
    groupId,
    members.map((m) => m.id),
  );
  const transfers = simplifyDebts(balances);
  const names = await namesFor(db, balances.keys());
  const recent = await db
    .select({ id: activity.id, summary: activity.summary, createdAt: activity.createdAt, actor: users.name })
    .from(activity)
    .innerJoin(users, eq(users.id, activity.actorId))
    .where(eq(activity.groupId, groupId))
    .orderBy(desc(activity.createdAt), desc(activity.id))
    .limit(25);

  return {
    group,
    members,
    balances: [...balances]
      .map(([id, balance]) => ({ userId: id, name: names.get(id) ?? "Former member", balance }))
      .sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name)),
    transfers: transfers.map((t) => ({
      ...t,
      fromName: names.get(t.fromId) ?? "Former member",
      toName: names.get(t.toId) ?? "Former member",
    })),
    activity: recent,
  };
}

export async function listExpenses(
  db: DB,
  groupId: string,
  userId: string,
  filters: ExpenseFilters = {},
) {
  await requireMembership(db, groupId, userId);
  const conditions = [eq(expenses.groupId, groupId)];
  if (filters.q) {
    const pattern = `%${filters.q.replace(/[%_\\]/g, "\\$&")}%`;
    conditions.push(sql`${expenses.description} like ${pattern} escape '\\'`);
  }
  if (filters.category) conditions.push(eq(expenses.category, filters.category));
  if (filters.payer) conditions.push(eq(expenses.payerId, filters.payer));
  if (filters.from) conditions.push(gte(expenses.date, filters.from));
  if (filters.to) conditions.push(lte(expenses.date, filters.to));

  const rows = await db
    .select({
      id: expenses.id,
      description: expenses.description,
      amount: expenses.amount,
      date: expenses.date,
      category: expenses.category,
      splitMode: expenses.splitMode,
      payerId: expenses.payerId,
      payerName: users.name,
    })
    .from(expenses)
    .innerJoin(users, eq(users.id, expenses.payerId))
    .where(and(...conditions))
    .orderBy(desc(expenses.date), desc(expenses.createdAt));

  const shares = rows.length
    ? await db
        .select({
          expenseId: expenseShares.expenseId,
          userId: expenseShares.userId,
          amount: expenseShares.amount,
        })
        .from(expenseShares)
        .where(inArray(expenseShares.expenseId, rows.map((r) => r.id)))
    : [];
  const byExpense = Map.groupBy(shares, (s) => s.expenseId);
  return rows.map((r) => ({ ...r, shares: byExpense.get(r.id) ?? [] }));
}

export async function listPayments(db: DB, groupId: string, userId: string) {
  await requireMembership(db, groupId, userId);
  return db
    .select({ id: payments.id, fromId: payments.fromId, toId: payments.toId, amount: payments.amount, date: payments.date })
    .from(payments)
    .where(eq(payments.groupId, groupId))
    .orderBy(desc(payments.date), desc(payments.createdAt));
}

/** Creates a shareable invite link token. Only its hash is stored. */
export async function createInvite(db: DB, groupId: string, userId: string, now = Date.now()) {
  await requireMembership(db, groupId, userId);
  const token = randomToken(24);
  const expiresAt = new Date(now + INVITE_TTL_MS);
  await db.batch([
    db.insert(invites).values({ id: hashToken(token), groupId, createdBy: userId, expiresAt }),
    db.insert(activity).values({ groupId, actorId: userId, summary: "created an invite link" }),
  ]);
  return { token, expiresAt };
}

async function findInvite(db: DB, token: string, now: number) {
  const [row] = await db
    .select({ groupId: invites.groupId, expiresAt: invites.expiresAt, groupName: groups.name })
    .from(invites)
    .innerJoin(groups, eq(groups.id, invites.groupId))
    .where(eq(invites.id, hashToken(token)))
    .limit(1);
  if (!row) throw new AppError("not_found", "This invite link is not valid");
  if (row.expiresAt.getTime() <= now) {
    throw new AppError("invalid", "This invite link has expired. Ask for a new one.");
  }
  return row;
}

export async function previewInvite(db: DB, token: string, now = Date.now()) {
  const invite = await findInvite(db, token, now);
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(memberships)
    .where(eq(memberships.groupId, invite.groupId));
  return { ...invite, memberCount: count };
}

/** Joins the group behind a valid invite. Joining twice is a no-op. */
export async function acceptInvite(db: DB, token: string, userId: string, now = Date.now()) {
  const invite = await findInvite(db, token, now);
  // ON CONFLICT DO NOTHING makes a double submit harmless instead of a PK violation.
  const inserted = await db
    .insert(memberships)
    .values({ groupId: invite.groupId, userId })
    .onConflictDoNothing()
    .returning({ userId: memberships.userId });
  if (inserted.length > 0) {
    await db
      .insert(activity)
      .values({ groupId: invite.groupId, actorId: userId, summary: "joined the group" });
  }
  return invite.groupId;
}

/** Leaving is allowed only with a zero balance, so nobody walks away from a debt. */
export async function leaveGroup(db: DB, groupId: string, userId: string) {
  const group = await requireMembership(db, groupId, userId);
  const balance = await getMemberBalance(db, groupId, userId);
  if (balance !== 0) {
    throw new AppError(
      "conflict",
      `Settle your balance of ${formatMoney(balance, group.currency)} before leaving`,
    );
  }
  await db.batch([
    db.delete(memberships).where(and(eq(memberships.groupId, groupId), eq(memberships.userId, userId))),
    db.insert(activity).values({ groupId, actorId: userId, summary: "left the group" }),
  ]);
}
