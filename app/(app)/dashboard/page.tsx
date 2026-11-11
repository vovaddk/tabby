import type { Metadata } from "next";
import Link from "next/link";
import { Money } from "@/components/money";
import { db } from "@/db";
import { listGroupsForUser, totalsByCurrency } from "@/lib/server/groups";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Your groups" };

function BalanceLine({ balance, currency }: { balance: number; currency: string }) {
  if (balance === 0) return <span className="text-muted">Settled up</span>;
  return balance > 0 ? (
    <span>
      You&rsquo;re owed <Money amount={balance} currency={currency} tone className="font-semibold" />
    </span>
  ) : (
    <span>
      You owe <Money amount={-balance} currency={currency} className="font-semibold text-owe" />
    </span>
  );
}

function TotalSentence({ currency, owed, owe }: { currency: string; owed: number; owe: number }) {
  const owedPart = <Money amount={owed} currency={currency} className="text-owed" />;
  const owePart = <Money amount={owe} currency={currency} className="text-owe" />;
  if (owed && owe) return <>You&rsquo;re owed {owedPart} and you owe {owePart}</>;
  if (owed) return <>You&rsquo;re owed {owedPart}</>;
  if (owe) return <>You owe {owePart}</>;
  return <>You&rsquo;re settled up in {currency}</>;
}

export default async function DashboardPage() {
  const user = await requireUser();
  const groups = await listGroupsForUser(db, user.id);
  const totals = totalsByCurrency(groups);
  const firstName = user.name.split(" ")[0];

  return (
    <div className="grid gap-10">
      <section aria-labelledby="totals-heading" className="grid gap-4">
        <h1 id="totals-heading" className="text-lg font-semibold text-muted">
          Hi {firstName}
        </h1>
        {totals.length === 0 ? (
          <p className="max-w-2xl font-display text-4xl font-bold sm:text-5xl">
            No tabs open yet. Start a group for your next trip, flat or dinner.
          </p>
        ) : (
          <ul className="grid gap-3">
            {totals.map((t) => (
              <li key={t.currency} className="max-w-3xl font-display text-3xl font-bold leading-tight sm:text-5xl">
                <TotalSentence {...t} />
              </li>
            ))}
          </ul>
        )}
        {totals.length > 1 && (
          <p className="text-sm text-muted">Totals are kept per currency. tabby never converts between them.</p>
        )}
      </section>

      <section aria-labelledby="groups-heading" className="grid gap-4">
        <div className="flex items-center justify-between gap-4">
          <h2 id="groups-heading" className="text-2xl font-bold">
            Groups
          </h2>
          <Link href="/groups/new" className="btn btn-primary">
            New group
          </Link>
        </div>
        {groups.length === 0 ? (
          <div className="panel text-muted">
            You&rsquo;re not in any groups. Create one, or open an invite link a friend sent you.
          </div>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] bg-surface">
            {groups.map((g) => (
              <li key={g.id}>
                <Link
                  href={`/groups/${g.id}`}
                  className="flex flex-col gap-1 px-5 py-4 hover:bg-fog/60 focus-visible:rounded-none sm:flex-row sm:items-center sm:justify-between"
                >
                  <span>
                    <span className="block text-lg font-semibold">{g.name}</span>
                    <span className="text-sm text-muted">
                      {g.memberCount} {g.memberCount === 1 ? "member" : "members"}, {g.currency}
                    </span>
                  </span>
                  <BalanceLine balance={g.balance} currency={g.currency} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
