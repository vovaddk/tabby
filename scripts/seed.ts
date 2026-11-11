/**
 * Demo data so reviewers can sign in immediately.
 *
 * DEMO-ONLY CREDENTIALS. Every seeded account uses the password below.
 *   email:    demo@tabby.test
 *   password: tabby-demo-2026
 *
 * Safe to re-run: it does nothing when the demo user already exists.
 */
import { eq } from "drizzle-orm";
import { createDb } from "../db/client";
import { users } from "../db/schema";
import { signUp } from "../lib/server/auth";
import { createExpense, recordPayment } from "../lib/server/expenses";
import { acceptInvite, createGroup, createInvite } from "../lib/server/groups";
import type { ExpenseInput } from "../lib/validation";
import { DATABASE_AUTH_TOKEN, DATABASE_URL } from "./env";

export const DEMO_EMAIL = "demo@tabby.test";
export const DEMO_PASSWORD = "tabby-demo-2026";

const db = createDb(DATABASE_URL, DATABASE_AUTH_TOKEN);

if (await db.query.users.findFirst({ where: eq(users.email, DEMO_EMAIL) })) {
  console.log("Demo data already present, nothing to do.");
  process.exit(0);
}

const person = (name: string, email: string) =>
  signUp(db, { name, email, password: DEMO_PASSWORD });

const sam = await person("Sam Rivera", DEMO_EMAIL);
const maya = await person("Maya Chen", "maya@tabby.test");
const jonas = await person("Jonas Weber", "jonas@tabby.test");
const priya = await person("Priya Nair", "priya@tabby.test");
const leo = await person("Leo Costa", "leo@tabby.test");

async function group(name: string, currency: string, owner: string, others: string[]) {
  const id = await createGroup(db, owner, { name, currency });
  const { token } = await createInvite(db, id, owner);
  for (const userId of others) await acceptInvite(db, token, userId);
  return id;
}

const everyone = [sam, maya, jonas, priya, leo];
const equal = (ids: string[]) => ids.map((userId) => ({ userId, value: "" }));
const weighted = (pairs: [string, string][]) =>
  pairs.map(([userId, value]) => ({ userId, value }));

const lisbon = await group("Lisbon long weekend", "EUR", sam, [maya, jonas, priya, leo]);
const lisbonExpenses: ExpenseInput[] = [
  { description: "Apartment in Alfama, 3 nights", amount: "640.00", payerId: sam, date: "2026-10-09", category: "lodging", splitMode: "equal", participants: equal(everyone) },
  { description: "Airport taxi", amount: "38.50", payerId: jonas, date: "2026-10-09", category: "transport", splitMode: "equal", participants: equal([sam, jonas, priya]) },
  { description: "Pastéis de Belém", amount: "16.20", payerId: sam, date: "2026-10-10", category: "food", splitMode: "equal", participants: equal(everyone) },
  { description: "Train to Sintra", amount: "22.80", payerId: priya, date: "2026-10-10", category: "transport", splitMode: "equal", participants: equal(everyone) },
  { description: "Pena Palace tickets", amount: "100.00", payerId: maya, date: "2026-10-10", category: "activities", splitMode: "equal", participants: equal(everyone) },
  { description: "Dinner at Taberna da Rua", amount: "187.40", payerId: priya, date: "2026-10-10", category: "food", splitMode: "shares", participants: weighted([[sam, "1"], [maya, "1"], [jonas, "2"], [priya, "1"], [leo, "1"]]) },
  { description: "Supermarket run", amount: "54.37", payerId: sam, date: "2026-10-11", category: "groceries", splitMode: "exact", participants: weighted([[sam, "20.00"], [maya, "14.37"], [leo, "20.00"]]) },
  { description: "Surf lesson in Costa da Caparica", amount: "150.00", payerId: leo, date: "2026-10-11", category: "activities", splitMode: "percent", participants: weighted([[sam, "40"], [jonas, "30"], [leo, "30"]]) },
  { description: "Tram 28 day passes", amount: "33.00", payerId: leo, date: "2026-10-11", category: "transport", splitMode: "equal", participants: equal(everyone) },
  { description: "Sunset drinks, Park bar", amount: "61.80", payerId: jonas, date: "2026-10-11", category: "food", splitMode: "equal", participants: equal([sam, maya, jonas, leo]) },
  { description: "Fado night", amount: "95.00", payerId: sam, date: "2026-10-12", category: "activities", splitMode: "equal", participants: equal(everyone) },
];
for (const e of lisbonExpenses) await createExpense(db, e.payerId, lisbon, e);
await recordPayment(db, leo, lisbon, { fromId: leo, toId: maya, amount: "80.00" }, new Date("2026-10-13"));

const flat = await group("Flat 4B", "USD", maya, [sam]);
await createExpense(db, sam, flat, { description: "Internet, October", amount: "59.99", payerId: sam, date: "2026-10-01", category: "utilities", splitMode: "equal", participants: equal([sam, maya]) });
await createExpense(db, sam, flat, { description: "Weekly groceries", amount: "83.15", payerId: sam, date: "2026-10-05", category: "groceries", splitMode: "equal", participants: equal([sam, maya]) });
await createExpense(db, maya, flat, { description: "Cleaning supplies", amount: "24.60", payerId: maya, date: "2026-10-19", category: "groceries", splitMode: "equal", participants: equal([sam, maya]) });

console.log(`Seeded ${DATABASE_URL}. Sign in as ${DEMO_EMAIL} / ${DEMO_PASSWORD} (demo only).`);
