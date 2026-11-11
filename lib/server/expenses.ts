import { asc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db/client";
import { activity, expenseShares, expenses, payments, users } from "@/db/schema";
import { CATEGORY_LABELS, SPLIT_MODE_LABELS } from "@/lib/constants";
import { toCsv } from "@/lib/csv";
import {
  formatMoney,
  MoneyError,
  parseAmount,
  parseSplitValue,
  splitExpense,
  toDecimalString,
} from "@/lib/money";
import type { ExpenseInput, PaymentInput } from "@/lib/validation";
import { assertAllMembers, requireMembership } from "./authz";
import { AppError } from "./errors";
import { listExpenses } from "./groups";

/** Validates the money side of an expense and resolves each person's share. */
export function resolveShares(input: ExpenseInput, currency: string) {
  const amount = parseAmount(input.amount, currency);
  if (amount === null || amount === 0) {
    throw new AppError("invalid", "Enter a valid amount", { amount: "Enter a valid amount" });
  }
  // Sorted by user id so remainder cents always land on the same people.
  const participants = [...input.participants].sort((a, b) => (a.userId < b.userId ? -1 : 1));
  const weighted = participants.map((p) => {
    const weight = parseSplitValue(input.splitMode, p.value, currency);
    if (weight === null) {
      throw new AppError("invalid", "Check the split values", {
        [`split.${p.userId}`]: "Enter a valid value",
      });
    }
    return { userId: p.userId, weight };
  });
  try {
    const shares = splitExpense(amount, input.splitMode, weighted);
    return {
      amount,
      shares: shares.map((s, i) => ({ ...s, weight: weighted[i].weight })),
    };
  } catch (error) {
    if (error instanceof MoneyError) {
      throw new AppError("invalid", error.message, { split: error.message });
    }
    throw error;
  }
}

export async function createExpense(db: DB, userId: string, groupId: string, input: ExpenseInput) {
  const group = await requireMembership(db, groupId, userId);
  const { amount, shares } = resolveShares(input, group.currency);
  await assertAllMembers(db, groupId, [input.payerId, ...shares.map((s) => s.userId)]);

  const id = crypto.randomUUID();
  await db.batch([
    db.insert(expenses).values({
      id,
      groupId,
      description: input.description,
      amount,
      payerId: input.payerId,
      date: input.date,
      category: input.category,
      splitMode: input.splitMode,
      createdBy: userId,
    }),
    db.insert(expenseShares).values(shares.map((s) => ({ expenseId: id, ...s }))),
    db.insert(activity).values({
      groupId,
      actorId: userId,
      summary: `added "${input.description}" (${formatMoney(amount, group.currency)})`,
    }),
  ]);
  return id;
}

async function requireExpense(db: DB, expenseId: string, userId: string) {
  const expense = await db.query.expenses.findFirst({ where: eq(expenses.id, expenseId) });
  if (!expense) throw new AppError("not_found", "Expense not found");
  try {
    const group = await requireMembership(db, expense.groupId, userId);
    return { expense, group };
  } catch {
    throw new AppError("not_found", "Expense not found");
  }
}

export async function getExpenseForEdit(db: DB, expenseId: string, userId: string) {
  const { expense, group } = await requireExpense(db, expenseId, userId);
  const shares = await db
    .select({ userId: expenseShares.userId, weight: expenseShares.weight, amount: expenseShares.amount })
    .from(expenseShares)
    .where(eq(expenseShares.expenseId, expenseId));
  // Everyone on the expense, including people who have since left the group.
  const involved = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, [expense.payerId, ...shares.map((s) => s.userId)]));
  return { expense, group, shares, involved };
}

export async function updateExpense(db: DB, userId: string, expenseId: string, input: ExpenseInput) {
  const { expense, group } = await requireExpense(db, expenseId, userId);
  const { amount, shares } = resolveShares(input, group.currency);
  // People already on this expense may have left the group since; only newcomers must be members.
  const existing = await db
    .select({ userId: expenseShares.userId })
    .from(expenseShares)
    .where(eq(expenseShares.expenseId, expenseId));
  const alreadyOn = new Set([expense.payerId, ...existing.map((s) => s.userId)]);
  const added = [input.payerId, ...shares.map((s) => s.userId)].filter((id) => !alreadyOn.has(id));
  if (added.length > 0) await assertAllMembers(db, group.id, added);

  await db.batch([
    db
      .update(expenses)
      .set({
        description: input.description,
        amount,
        payerId: input.payerId,
        date: input.date,
        category: input.category,
        splitMode: input.splitMode,
        updatedAt: new Date(),
      })
      .where(eq(expenses.id, expenseId)),
    db.delete(expenseShares).where(eq(expenseShares.expenseId, expenseId)),
    db.insert(expenseShares).values(shares.map((s) => ({ expenseId, ...s }))),
    db.insert(activity).values({
      groupId: group.id,
      actorId: userId,
      summary:
        expense.amount === amount
          ? `edited "${input.description}"`
          : `edited "${input.description}" (${formatMoney(expense.amount, group.currency)} to ${formatMoney(amount, group.currency)})`,
    }),
  ]);
  return group.id;
}

export async function deleteExpense(db: DB, userId: string, expenseId: string) {
  const { expense, group } = await requireExpense(db, expenseId, userId);
  await db.batch([
    db.delete(expenseShares).where(eq(expenseShares.expenseId, expenseId)),
    db.delete(expenses).where(eq(expenses.id, expenseId)),
    db.insert(activity).values({
      groupId: group.id,
      actorId: userId,
      summary: `deleted "${expense.description}" (${formatMoney(expense.amount, group.currency)})`,
    }),
  ]);
  return group.id;
}

/** Records money changing hands between two members ("settle up"). */
export async function recordPayment(db: DB, userId: string, groupId: string, input: PaymentInput, today = new Date()) {
  const group = await requireMembership(db, groupId, userId);
  if (input.fromId === input.toId) {
    throw new AppError("invalid", "Pick two different people");
  }
  const amount = parseAmount(input.amount, group.currency);
  if (amount === null || amount === 0) {
    throw new AppError("invalid", "Enter a valid amount", { amount: "Enter a valid amount" });
  }
  await assertAllMembers(db, groupId, [input.fromId, input.toId]);
  const people = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, [input.fromId, input.toId]));
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "Someone";

  const id = crypto.randomUUID();
  await db.batch([
    db.insert(payments).values({
      id,
      groupId,
      fromId: input.fromId,
      toId: input.toId,
      amount,
      date: today.toISOString().slice(0, 10),
      createdBy: userId,
    }),
    db.insert(activity).values({
      groupId,
      actorId: userId,
      summary: `recorded ${name(input.fromId)} paying ${name(input.toId)} ${formatMoney(amount, group.currency)}`,
    }),
  ]);
  return id;
}

/** CSV of every expense with one column per person's share. */
export async function exportExpensesCsv(db: DB, groupId: string, userId: string) {
  const group = await requireMembership(db, groupId, userId);
  const rows = await listExpenses(db, groupId, userId);
  const peopleIds = new Set(rows.flatMap((r) => [r.payerId, ...r.shares.map((s) => s.userId)]));
  const people = peopleIds.size
    ? await db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(inArray(users.id, [...peopleIds]))
        .orderBy(asc(users.name))
    : [];

  const header = [
    "Date",
    "Description",
    "Category",
    "Paid by",
    "Amount",
    "Currency",
    "Split",
    ...people.map((p) => `Share: ${p.name}`),
  ];
  const body = rows.map((r) => {
    const byUser = new Map(r.shares.map((s) => [s.userId, s.amount]));
    return [
      r.date,
      r.description,
      CATEGORY_LABELS[r.category],
      r.payerName,
      toDecimalString(r.amount, group.currency),
      group.currency,
      SPLIT_MODE_LABELS[r.splitMode],
      ...people.map((p) => toDecimalString(byUser.get(p.id) ?? 0, group.currency)),
    ];
  });
  return { csv: toCsv([header, ...body]), group };
}
