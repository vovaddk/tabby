import Link from "next/link";
import { Logo } from "@/components/logo";
import { formatMoney, splitExpense } from "@/lib/money";
import { computeBalances, simplifyDebts } from "@/lib/settle";
import { getCurrentUser } from "@/lib/server/session";

// A real run of the app's own split and settle code, rendered on the landing page.
const PEOPLE = { maya: "Maya", jonas: "Jonas", priya: "Priya", leo: "Leo", sam: "Sam" } as const;
type Person = keyof typeof PEOPLE;
const everyone = Object.keys(PEOPLE) as Person[];
const SAMPLE: { what: string; payer: Person; amount: number; who: Person[] }[] = [
  { what: "Apartment", payer: "maya", amount: 64000, who: everyone },
  { what: "Airport taxi", payer: "jonas", amount: 3850, who: ["sam", "jonas", "priya"] },
  { what: "Dinner", payer: "priya", amount: 18740, who: everyone },
  { what: "Surf lesson", payer: "leo", amount: 15000, who: ["sam", "jonas", "leo"] },
  { what: "Fado night", payer: "sam", amount: 9500, who: everyone },
  { what: "Tram passes", payer: "leo", amount: 3300, who: everyone },
];
const expenses = SAMPLE.map((e) => ({
  payerId: e.payer,
  amount: e.amount,
  shares: splitExpense(e.amount, "equal", e.who.map((userId) => ({ userId, weight: 1 }))),
}));
const iouCount = expenses.reduce((n, e) => n + e.shares.filter((s) => s.userId !== e.payerId).length, 0);
const transfers = simplifyDebts(computeBalances(expenses));
const name = (id: string) => PEOPLE[id as Person];

export default async function Home() {
  const user = await getCurrentUser();

  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav aria-label="Account" className="flex items-center gap-2">
          {user ? (
            <Link href="/dashboard" className="btn btn-primary btn-sm">
              Open your groups
            </Link>
          ) : (
            <>
              <Link href="/sign-in" className="btn btn-quiet btn-sm">
                Sign in
              </Link>
              <Link href="/sign-up" className="btn btn-primary btn-sm">
                Create account
              </Link>
            </>
          )}
        </nav>
      </header>

      <main id="main" className="mx-auto grid w-full max-w-6xl flex-1 gap-16 px-5 pb-20 pt-8 sm:pt-16">
        <section className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]" aria-labelledby="hero-heading">
          <div className="grid gap-6">
            <h1 id="hero-heading" className="max-w-xl text-5xl font-extrabold sm:text-7xl">
              <span className="block">{iouCount} IOUs.</span>
              <span className="block">{transfers.length} payments.</span>
            </h1>
            <p className="max-w-lg text-lg text-muted">
              tabby keeps the running tab for trips, flats and dinners, splits every bill to the cent, and
              tells everyone the shortest way to get square.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href={user ? "/dashboard" : "/sign-up"} className="btn btn-primary">
                {user ? "Open your groups" : "Start a group"}
              </Link>
              {!user && (
                <Link href="/sign-in" className="btn btn-quiet">
                  Sign in
                </Link>
              )}
            </div>
          </div>

          <figure className="panel grid gap-5" aria-labelledby="demo-caption">
            <figcaption id="demo-caption" className="text-sm text-muted">
              A weekend in Lisbon: {SAMPLE.length} shared costs between {everyone.length} friends
            </figcaption>
            <ul className="flex flex-wrap gap-2" aria-label="Shared costs">
              {SAMPLE.map((e) => (
                <li key={e.what} className="rounded-full bg-fog px-3 py-1 text-sm">
                  {PEOPLE[e.payer]} paid for {e.what.toLowerCase()}{" "}
                  <span className="amount font-semibold">{formatMoney(e.amount, "EUR")}</span>
                </li>
              ))}
            </ul>
            <div className="h-px bg-line" aria-hidden="true" />
            <ol className="grid gap-3" aria-label="Payments that settle everything">
              {transfers.map((t) => (
                <li
                  key={`${t.fromId}-${t.toId}`}
                  className="flex items-baseline justify-between gap-4 border-l-4 border-tab pl-4"
                >
                  <span className="text-lg">
                    <span className="font-semibold">{name(t.fromId)}</span> pays{" "}
                    <span className="font-semibold">{name(t.toId)}</span>
                  </span>
                  <span className="amount font-display text-2xl font-bold">{formatMoney(t.amount, "EUR")}</span>
                </li>
              ))}
            </ol>
          </figure>
        </section>

        <section aria-labelledby="how-heading" className="grid gap-8 border-t border-line pt-12">
          <h2 id="how-heading" className="text-3xl font-bold">
            Built for the awkward bits
          </h2>
          <dl className="grid gap-8 sm:grid-cols-3">
            <div className="grid gap-2">
              <dt className="font-display text-xl font-bold">Split it your way</dt>
              <dd className="text-muted">
                Equally, by exact amounts, by percentages or by shares. Two shares for whoever ordered the
                seafood platter.
              </dd>
            </div>
            <div className="grid gap-2">
              <dt className="font-display text-xl font-bold">Every cent accounted for</dt>
              <dd className="text-muted">
                €10 between three people is €3.34, €3.33 and €3.33. Amounts are stored as whole cents, so
                totals never drift.
              </dd>
            </div>
            <div className="grid gap-2">
              <dt className="font-display text-xl font-bold">Fewer bank transfers</dt>
              <dd className="text-muted">
                Debts are netted across the whole group, so nobody pays a friend who then pays someone else.
              </dd>
            </div>
          </dl>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-5 py-8 text-sm text-muted">
        tabby is an open-source portfolio project, MIT licensed.
      </footer>
    </div>
  );
}
