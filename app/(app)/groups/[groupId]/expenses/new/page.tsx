import type { Metadata } from "next";
import Link from "next/link";
import { ExpenseForm } from "@/components/expense-form";
import { db } from "@/db";
import { getGroupOverview } from "@/lib/server/groups";
import { orNotFound } from "@/lib/server/not-found";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Add expense" };

export default async function NewExpensePage({ params }: PageProps<"/groups/[groupId]/expenses/new">) {
  const user = await requireUser();
  const { groupId } = await params;
  const { group, members } = await orNotFound(getGroupOverview(db, groupId, user.id));

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <Link href={`/groups/${group.id}`} className="w-fit text-sm font-semibold text-muted hover:text-ink">
        Back to {group.name}
      </Link>
      <div className="panel">
        <h1 className="mb-6 text-3xl font-bold">Add expense</h1>
        <ExpenseForm
          groupId={group.id}
          currency={group.currency}
          members={members}
          initial={{
            description: "",
            amount: "",
            payerId: user.id,
            date: new Date().toISOString().slice(0, 10),
            category: "food",
            splitMode: "equal",
            values: Object.fromEntries(members.map((m) => [m.id, ""])),
          }}
        />
      </div>
    </div>
  );
}
