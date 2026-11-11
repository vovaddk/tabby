import type { Metadata } from "next";
import Link from "next/link";
import { BalanceChart } from "@/components/balance-chart";
import { InviteLink, LeaveGroupButton, SettleUpButton } from "@/components/group-controls";
import { Money } from "@/components/money";
import { db } from "@/db";
import { CATEGORIES, CATEGORY_LABELS } from "@/lib/constants";
import { formatMoney, toDecimalString } from "@/lib/money";
import { getGroupOverview, listExpenses } from "@/lib/server/groups";
import { orNotFound } from "@/lib/server/not-found";
import { requireMembership } from "@/lib/server/authz";
import { getCurrentUser, requireUser } from "@/lib/server/session";
import { expenseFiltersSchema } from "@/lib/validation";

export async function generateMetadata({ params }: PageProps<"/groups/[groupId]">): Promise<Metadata> {
  const user = await getCurrentUser();
  const { groupId } = await params;
  const group = user ? await requireMembership(db, groupId, user.id).catch(() => null) : null;
  return { title: group?.name ?? "Group" };
}

const dateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

export default async function GroupPage({ params, searchParams }: PageProps<"/groups/[groupId]">) {
  const user = await requireUser();
  const { groupId } = await params;
  const filters = expenseFiltersSchema.parse(await searchParams);
  const [overview, expenses] = await orNotFound(
    Promise.all([getGroupOverview(db, groupId, user.id), listExpenses(db, groupId, user.id, filters)]),
  );
  const { group, members, balances, transfers, activity } = overview;
  const currency = group.currency;
  const filtered = Object.values(filters).some(Boolean);
  const myBalance = balances.find((b) => b.userId === user.id)?.balance ?? 0;
  const filteredTotal = expenses.reduce((a, e) => a + e.amount, 0);

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <Link href="/dashboard" className="w-fit text-sm font-semibold text-muted hover:text-ink">
            Your groups
          </Link>
          <h1 className="text-4xl font-extrabold sm:text-5xl">{group.name}</h1>
          <p className="text-muted">
            {members.length} {members.length === 1 ? "member" : "members"} in {currency}.{" "}
            {myBalance === 0 ? (
              "You're settled up."
            ) : myBalance > 0 ? (
              <>
                You&rsquo;re owed <Money amount={myBalance} currency={currency} tone className="font-semibold" />.
              </>
            ) : (
              <>
                You owe <Money amount={-myBalance} currency={currency} className="font-semibold text-owe" />.
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/groups/${group.id}/export`} className="btn btn-quiet" download>
            Export CSV
          </a>
          <Link href={`/groups/${group.id}/expenses/new`} className="btn btn-primary">
            Add expense
          </Link>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="grid gap-6 lg:order-1 order-2">
          <section aria-labelledby="expenses-heading" className="grid gap-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="expenses-heading" className="text-2xl font-bold">
                Expenses
              </h2>
              <p className="text-sm text-muted">
                {expenses.length} {expenses.length === 1 ? "expense" : "expenses"},{" "}
                <Money amount={filteredTotal} currency={currency} />
                {filtered ? " matching" : " in total"}
              </p>
            </div>

            <form
              method="get"
              className="panel grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
              aria-label="Filter expenses"
            >
              <div className="field sm:col-span-2">
                <label htmlFor="q" className="field-label">
                  Search
                </label>
                <input id="q" name="q" type="search" className="input" defaultValue={filters.q} placeholder="Dinner, taxi…" />
              </div>
              <div className="field">
                <label htmlFor="category" className="field-label">
                  Category
                </label>
                <select id="category" name="category" className="input" defaultValue={filters.category ?? ""}>
                  <option value="">All categories</option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="payer" className="field-label">
                  Paid by
                </label>
                <select id="payer" name="payer" className="input" defaultValue={filters.payer ?? ""}>
                  <option value="">Anyone</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="from" className="field-label">
                  From
                </label>
                <input id="from" name="from" type="date" className="input" defaultValue={filters.from} />
              </div>
              <div className="field">
                <label htmlFor="to" className="field-label">
                  To
                </label>
                <input id="to" name="to" type="date" className="input" defaultValue={filters.to} />
              </div>
              <div className="flex items-end gap-2 sm:col-span-2">
                <button type="submit" className="btn btn-primary btn-sm">
                  Apply filters
                </button>
                {filtered && (
                  <Link href={`/groups/${group.id}`} className="btn btn-quiet btn-sm">
                    Clear
                  </Link>
                )}
              </div>
            </form>

            {expenses.length === 0 ? (
              <div className="panel text-muted">
                {filtered ? (
                  "No expenses match these filters."
                ) : (
                  <>
                    Nothing on the tab yet.{" "}
                    <Link href={`/groups/${group.id}/expenses/new`} className="font-semibold text-cobalt underline underline-offset-4">
                      Add the first expense
                    </Link>
                    .
                  </>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] bg-surface" aria-label="Expense list">
                {expenses.map((e) => {
                  const mine = e.shares.find((s) => s.userId === user.id)?.amount ?? 0;
                  const net = (e.payerId === user.id ? e.amount : 0) - mine;
                  return (
                    <li key={e.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-4">
                      <time dateTime={e.date} className="w-12 text-center text-xs font-semibold uppercase leading-tight text-muted">
                        {dateFormat.format(new Date(`${e.date}T00:00:00Z`))}
                      </time>
                      <div className="min-w-0">
                        <Link
                          href={`/groups/${group.id}/expenses/${e.id}/edit`}
                          className="block truncate font-semibold hover:underline"
                        >
                          {e.description}
                        </Link>
                        <p className="text-sm text-muted">
                          {e.payerId === user.id ? "You" : e.payerName} paid{" "}
                          <Money amount={e.amount} currency={currency} />, {CATEGORY_LABELS[e.category].toLowerCase()}
                        </p>
                      </div>
                      <p className="text-right text-sm">
                        {net === 0 ? (
                          <span className="text-muted">{mine === 0 ? "Not involved" : "Even"}</span>
                        ) : net > 0 ? (
                          <>
                            <span className="block text-muted">you lent</span>
                            <Money amount={net} currency={currency} className="font-semibold text-owed" />
                          </>
                        ) : (
                          <>
                            <span className="block text-muted">you owe</span>
                            <Money amount={-net} currency={currency} className="font-semibold text-owe" />
                          </>
                        )}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="activity-heading" className="grid gap-3">
            <h2 id="activity-heading" className="text-2xl font-bold">
              Activity
            </h2>
            <ol className="panel grid gap-3 text-sm">
              {activity.map((a) => (
                <li key={a.id} className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-4">
                  <span>
                    <span className="font-semibold">{a.actor}</span> {a.summary}
                  </span>
                  <time dateTime={a.createdAt.toISOString()} className="shrink-0 text-muted">
                    {timeFormat.format(a.createdAt)}
                  </time>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="order-1 grid gap-6 lg:order-2 lg:sticky lg:top-24" aria-label="Balances and settling up">
          <section aria-labelledby="balances-heading" className="panel grid gap-4">
            <h2 id="balances-heading" className="text-xl font-bold">
              Balances
            </h2>
            <BalanceChart balances={balances} currency={currency} currentUserId={user.id} />
          </section>

          <section aria-labelledby="settle-heading" className="panel grid gap-4">
            <div>
              <h2 id="settle-heading" className="text-xl font-bold">
                Settle up
              </h2>
              <p className="text-sm text-muted">
                {transfers.length === 0
                  ? "Everyone is even."
                  : `${transfers.length} ${transfers.length === 1 ? "payment clears" : "payments clear"} every balance.`}
              </p>
            </div>
            {transfers.length > 0 && (
              <ul className="grid gap-4">
                {transfers.map((t) => {
                  const from = t.fromId === user.id ? "You" : t.fromName;
                  const to = t.toId === user.id ? "you" : t.toName;
                  return (
                    <li key={`${t.fromId}-${t.toId}`} className="grid gap-2 rounded-2xl bg-fog p-4">
                      <p>
                        <span className="font-semibold">{from}</span> {t.fromId === user.id ? "pay" : "pays"}{" "}
                        <span className="font-semibold">{to}</span>
                        <Money amount={t.amount} currency={currency} className="block font-display text-2xl font-bold" />
                      </p>
                      <SettleUpButton
                        groupId={group.id}
                        fromId={t.fromId}
                        toId={t.toId}
                        amount={toDecimalString(t.amount, currency)}
                        label={`Record ${t.fromName} paying ${t.toName} ${formatMoney(t.amount, currency)}`}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="people-heading" className="panel grid gap-4">
            <h2 id="people-heading" className="text-xl font-bold">
              People
            </h2>
            <ul className="grid gap-1 text-sm">
              {members.map((m) => (
                <li key={m.id}>
                  {m.name}
                  {m.id === user.id && <span className="text-muted"> (you)</span>}
                </li>
              ))}
            </ul>
            <InviteLink groupId={group.id} />
            <LeaveGroupButton groupId={group.id} />
          </section>
        </aside>
      </div>
    </div>
  );
}
