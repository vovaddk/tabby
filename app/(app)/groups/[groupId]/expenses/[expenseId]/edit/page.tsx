import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExpenseForm } from "@/components/expense-form";
import { DeleteExpenseButton } from "@/components/group-controls";
import { db } from "@/db";
import { toDecimalString } from "@/lib/money";
import { getExpenseForEdit } from "@/lib/server/expenses";
import { getGroupOverview } from "@/lib/server/groups";
import { orNotFound } from "@/lib/server/not-found";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Edit expense" };

export default async function EditExpensePage({
  params,
}: PageProps<"/groups/[groupId]/expenses/[expenseId]/edit">) {
  const user = await requireUser();
  const { groupId, expenseId } = await params;
  const { expense, group, shares, involved } = await orNotFound(
    getExpenseForEdit(db, expenseId, user.id),
  );
  if (group.id !== groupId) notFound();
  const { members: current } = await getGroupOverview(db, group.id, user.id);
  // Keep people who left the group but are still on this expense, so saving doesn't drop them.
  const currentIds = new Set(current.map((m) => m.id));
  const members = [
    ...current,
    ...involved.filter((p) => !currentIds.has(p.id)).map((p) => ({ ...p, name: `${p.name} (left)` })),
  ];

  const raw = (weight: number) => {
    if (expense.splitMode === "exact") return toDecimalString(weight, group.currency);
    if (expense.splitMode === "percent") return (weight / 100).toFixed(2).replace(/\.00$/, "");
    if (expense.splitMode === "shares") return String(weight);
    return "";
  };

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <Link href={`/groups/${group.id}`} className="w-fit text-sm font-semibold text-muted hover:text-ink">
        Back to {group.name}
      </Link>
      <div className="panel">
        <h1 className="mb-6 text-3xl font-bold">Edit expense</h1>
        <ExpenseForm
          groupId={group.id}
          expenseId={expense.id}
          currency={group.currency}
          members={members}
          initial={{
            description: expense.description,
            amount: toDecimalString(expense.amount, group.currency),
            payerId: expense.payerId,
            date: expense.date,
            category: expense.category,
            splitMode: expense.splitMode,
            values: Object.fromEntries(shares.map((s) => [s.userId, raw(s.weight)])),
          }}
        />
      </div>
      <div className="panel grid gap-3">
        <h2 className="text-lg font-bold">Delete this expense</h2>
        <p className="text-sm text-muted">Balances update straight away. The activity log keeps a record.</p>
        <DeleteExpenseButton expenseId={expense.id} />
      </div>
    </div>
  );
}
