# tabby

[![CI](https://github.com/vovaddk/tabby/actions/workflows/ci.yml/badge.svg)](https://github.com/vovaddk/tabby/actions/workflows/ci.yml)

**Split group expenses and settle up with the fewest possible payments.**

tabby keeps the running tab for trips, shared flats and dinners. Add what you paid, choose how to split it, and tabby tells everyone who pays whom. The amounts are exact to the cent, and the list of payments is as short as it can be.

![Group page with expenses, balances and suggested payments](docs/group.png)

| Dashboard | Expense form | Mobile |
| --- | --- | --- |
| ![Dashboard](docs/dashboard.png) | ![Expense form with share-based split](docs/expense-form.png) | ![Group page on a phone](docs/group-mobile.png) |

## Features

- **Accounts.** Email and password sign-up and sign-in. Passwords are hashed with argon2id. Sessions use HTTP-only cookies. After 5 failed sign-ins, the email is locked out for 15 minutes.
- **Groups.** Create a group with one ISO 4217 currency. Invite people with a shareable link that expires after 7 days. Members can leave once their balance is zero.
- **Expenses.** Each expense has a description, amount, payer, date and category. Split it four ways: **equally**, by **exact amounts**, by **percentages** or by **shares**. The form previews each person's share while you type. It runs the same split code as the server.
- **Edit and delete.** Any member can edit or delete an expense. Every change goes into the group's activity log. People who have left the group stay on their old expenses and can be kept when editing. Anyone newly added to an expense must be a current member.
- **Balances and settling up.** Each group page shows a diverging balance chart and the shortest list of payments that settles everyone. "Record payment" logs a settlement.
- **Dashboard.** Shows what you are owed and what you owe across all your groups, totalled per currency. Currencies are never converted.
- **Filters and export.** Filter expenses by text, category, payer and date range. Export a group's expenses as CSV, with one share column per person.
- **Authorization everywhere.** Every page, server action and route checks group membership in the service layer. Unit and end-to-end tests cover it.

## Stack, and why

| Choice | Why |
| --- | --- |
| **Next.js 16** (App Router, Server Actions, TypeScript strict) | One deployable unit. Server Components read the database directly. Mutations are typed server actions with built-in Origin checks against CSRF. |
| **Drizzle ORM + libSQL** | Type-safe SQL without a heavy runtime. Locally it is a SQLite file with no setup. The same driver connects to [Turso](https://turso.tech) in production. Migrations are plain SQL files in `db/migrations`. |
| **Hand-rolled, Lucia-style session auth** | Lucia v3 is deprecated, and its authors now publish it as a guide to building sessions yourself. tabby follows that guide. A random 160-bit token goes in an HTTP-only cookie. Only its SHA-256 hash is stored, in a `sessions` table, with sliding expiry. This uses `@oslojs/crypto` and `@oslojs/encoding`. Passwords use `@node-rs/argon2` (argon2id, OWASP parameters). Auth.js credentials mode was the alternative, but it steers you towards JWT sessions that cannot be revoked server-side. |
| **zod 4** | Validates every boundary: form data in server actions, search params on the filter form, and invite tokens. |
| **Tailwind CSS 4** | Design tokens live in one `@theme` block. Shared components are a few CSS classes, with no UI kit dependency. |
| **Vitest + Playwright** | Fast unit tests for the pure domain code and the DB-backed services. A real-browser end-to-end run covers the main flow. |

`cacheComponents` is switched off on purpose. Every page shows per-user, request-time ledger data, so there is no static shell worth caching.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["React components<br/>(forms, live split preview)"]
  end
  subgraph Next.js server
    P["proxy.ts<br/>optimistic redirect + cookie refresh"]
    RSC["Server Components<br/>app/(app)/**/page.tsx"]
    SA["Server Actions<br/>lib/actions/*"]
    RH["Route handler<br/>CSV export"]
    SVC["Service layer<br/>lib/server/*<br/>membership checks, zod-validated input"]
    DOM["Pure domain<br/>lib/money, lib/settle, lib/csv"]
  end
  DB[("SQLite / libSQL<br/>Drizzle schema")]

  UI -->|form submit| SA
  UI -.->|same split code| DOM
  P --> RSC
  RSC --> SVC
  SA --> SVC
  RH --> SVC
  SVC --> DOM
  SVC --> DB
```

- `lib/money.ts`, `lib/settle.ts` and `lib/csv.ts` are pure TypeScript. They import no framework or I/O code, and they are tested on their own.
- `lib/server/*` services take a `db` handle and a `userId`. Each one checks membership before it reads or writes. Tests run them against a real migrated SQLite file.
- `lib/actions/*` are thin server actions. Each resolves the session user, parses input with zod and calls a service.

```
app/            routes: landing, (auth), (app)/dashboard, (app)/groups/..., join/[token]
components/     UI components (forms, balance chart, header)
db/             Drizzle schema, client, SQL migrations
lib/            money, settle, csv, validation, constants
lib/server/     auth, authz, groups, expenses (service layer)
lib/actions/    server actions
scripts/        migrate and seed
tests/          Vitest unit and service tests
e2e/            Playwright tests and screenshot capture
```

## How the money math works

- **Integers only.** Every amount is stored as an integer count of the currency's minor unit: cents for EUR, yen for JPY. The number of decimals comes from `Intl.NumberFormat`. User input is parsed as a string (`"19.99"` becomes `1999`), so `19.99 * 100 = 1998.9999…` can never happen. The parser accepts a decimal comma (`"12,50"` is 12.50) and well-formed thousands separators (`"1,234.50"`). It rejects anything ambiguous, such as `"1,23,4"`, instead of guessing.
- **Largest-remainder allocation.** `allocate(total, weights)` gives each person `floor(total × weight / Σweights)`. The few cents left over go one at a time to the people with the largest fractional remainder. Ties go to the earlier person. Products are computed in `BigInt`, so large share counts cannot overflow.
- **Deterministic.** Participants are sorted by user id before allocation, so the same expense always puts the extra cent on the same person.
- **Four split modes, one function.** All four modes go through `allocate`:
  - *Equal* uses weight 1 for everyone.
  - *Shares* uses the share counts.
  - *Percent* uses basis points (33.33% is 3333) and must total exactly 10000.
  - *Exact* uses the typed amounts and must add up to the expense total.
- **Invariant.** The shares of every expense sum to exactly its amount. The tests check this with thousands of randomised totals and weights. For example, €10.00 split three ways is €3.34, €3.33 and €3.33.

## How debt simplification works

1. **Net balances.** For each member: what they paid, minus their shares, plus payments they made, minus payments they received. A positive balance means the group owes you. Because every expense's shares sum to its amount, the balances always sum to zero. `simplifyDebts` refuses input where they don't.
2. **Greedy matching.** Take the member owed the most and the member who owes the most. The debtor pays the creditor the smaller of the two amounts. Repeat until everyone is at zero. Ties are broken by user id, so the list is stable between page loads.
3. **Why this is good enough.** Every step settles at least one person, so `n` people with non-zero balances need at most `n − 1` payments. Finding the true minimum is NP-hard: it reduces to splitting the balances into as many zero-sum subsets as possible. The greedy result is optimal or very close for groups of friends.
4. **What the tests prove.** On 500 random ledgers, `tests/settle.test.ts` checks that:
   - balances net to zero;
   - after the suggested payments, every balance is exactly zero;
   - there are never more than `n − 1` payments;
   - money only flows from people who owe to people who are owed;
   - the total paid equals the total owed;
   - the output is deterministic.

## Getting started

Requirements: Node.js 24+.

```bash
npm install
cp .env.example .env    # optional: the default is a local SQLite file, tabby.db
npm run db:setup        # apply migrations, then seed demo data
npm run dev             # http://localhost:3000
```

### Demo login (demo only)

The seed creates a demo account with a 5-person Lisbon trip and a 2-person shared flat:

- **Email:** `demo@tabby.test`
- **Password:** `tabby-demo-2026`

The four friends (`maya@`, `jonas@`, `priya@`, `leo@tabby.test`) use the same password. These credentials also appear in `scripts/seed.ts`. They are for local demos only. Never seed them into a public deployment.

### Pointing at Turso or Postgres

- **Turso / remote libSQL:** set `DATABASE_URL=libsql://<db>-<org>.turso.io` and `DATABASE_AUTH_TOKEN`, then run `npm run db:migrate`. No code changes are needed.
- **Postgres:** change the schema imports from `drizzle-orm/sqlite-core` to `drizzle-orm/pg-core`, swap `integer(..., { mode: "timestamp_ms" })` for `timestamp`, and switch `db/client.ts` to `drizzle-orm/node-postgres`. Set `dialect: "postgresql"` in `drizzle.config.ts` and regenerate migrations. The services use only portable query-builder calls. The one exception is the `LIKE … ESCAPE` filter, which works in both databases.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `file:tabby.db` | libSQL connection string. A local file or `libsql://…`. |
| `DATABASE_AUTH_TOKEN` | empty | Auth token for Turso or another remote libSQL server. |

Only `.env.example` is committed. `.gitignore` excludes every other `.env*` file and all `*.db` files.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the dev server. |
| `npm run build` / `npm start` | Make a production build, then serve it. |
| `npm run lint` | Run ESLint with the Next.js core-web-vitals and TypeScript rules. |
| `npm run typecheck` | Generate route types, then run `tsc --noEmit` (strict). |
| `npm test` | Run the Vitest unit and service tests. |
| `npm run e2e` | Run the Playwright end-to-end tests against a fresh, seeded `e2e.db`. |
| `npm run screenshots` | Regenerate the images in `docs/`. |
| `npm run db:generate` | Generate a SQL migration from `db/schema.ts`. |
| `npm run db:migrate` | Apply migrations. `-- --reset` first deletes a local `file:` database. |
| `npm run db:seed` | Seed demo data. Does nothing if the demo user already exists. |

## Testing

- **`tests/money.test.ts`** covers amount and percent parsing, remainder cents in every split mode, rejection of percentages that don't sum to 100%, and randomised checks that no cent is ever lost or invented.
- **`tests/settle.test.ts`** covers balance computation and the debt simplification invariants on random ledgers.
- **`tests/csv.test.ts`** covers quoting of commas, quotes and newlines, and neutralising spreadsheet formulas (`=`, `+`, `-`, `@`) while keeping negative numbers intact.
- **`tests/authz.test.ts`** runs the real service layer against a migrated SQLite file. It checks that:
  - non-members get "not found" from every read, write, export and invite operation;
  - payers and participants must be members;
  - expired invite links are rejected;
  - leaving with an open balance is blocked;
  - the login lockout works;
  - sessions expire and can be revoked.
- **`e2e/split-and-settle.spec.ts`** drives Chrome through the main flow:
  1. Sign up, create a group and make an invite link.
  2. A second user is refused access to the group, then joins through the link.
  3. Add an expense and check the live remainder-cent preview.
  4. See the balance, record the payment and see everyone settled.

  The same file also checks that a bad percentage split is rejected, that the demo login and CSV export work, and that signed-out visitors are redirected.

Locally, Playwright uses your installed Chrome (`channel: "chrome"`). CI installs Playwright's Chromium.

## Security notes

- **Passwords** are hashed with argon2id (19 MiB of memory, 2 iterations).
- **Account enumeration:** sign-in gives the same message for a wrong password and an unknown email. It also checks unknown emails against a dummy hash, so response time doesn't reveal which emails exist. Sign-up still says when an email is already registered. Fixing that needs email verification, which is on the roadmap.
- **Sessions:** the cookie holds a random 160-bit token. It is `HttpOnly`, `SameSite=Lax`, `Secure` in production and lasts 30 days, extended while you use the app. The database stores only the token's SHA-256 hash. Signing out deletes the session row.
- **Brute force:** sign-in attempts are counted per email in fixed 15-minute windows. After 5 failures, the email is locked until its window ends. Refused attempts don't extend the window, so trickling guesses can't keep an account locked. Every attempt is counted with one atomic SQL upsert before the password is checked, so parallel guesses cannot get past the limit. The trade-off is that, because the lockout is per email, anyone who knows an email address can lock that account for up to 15 minutes. Per-IP limiting is on the roadmap.
- **Authorization** happens in the service layer, not only in the UI. Non-members get the same 404 as a missing group, so group ids cannot be probed. `proxy.ts` only redirects early; it is not trusted for access control.
- **CSRF:** server actions are POST-only, and Next.js rejects them when the Origin header doesn't match. Session cookies are `SameSite=Lax`.
- **Input:** zod validates every server boundary. Amounts are bounds-checked integers. The `?next=` redirect only accepts same-site relative paths.
- **Invite links:** the token is 192 random bits and only its hash is stored. Links expire after 7 days.
- **CSV export** escapes per RFC 4180 and prefixes formula-like text cells with `'` to block CSV injection.

## Roadmap

- Rate-limit sign-in per IP as well as per email, and back the limiter with a shared store when running more than one instance.
- Optimistic UI and undo for deleting expenses. Today a deletion is immediate and only recorded in the activity log.
- Itemised receipts: split individual line items, with tax and tip spread proportionally.
- Email verification and password reset. Accounts are not verified today. With verification in place, sign-up can stop revealing which emails are registered: it would always answer "check your inbox".

## License

[MIT](LICENSE) © 2026 Vova Dudnyk
