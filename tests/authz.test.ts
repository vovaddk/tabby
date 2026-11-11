import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db/client";
import { loginThrottle, users } from "@/db/schema";
import {
  createSession,
  invalidateSession,
  isUniqueViolation,
  LOCKOUT_MS,
  MAX_FAILED_LOGINS,
  SESSION_TTL_MS,
  signIn,
  signUp,
  validateSessionToken,
} from "@/lib/server/auth";
import { requireMembership } from "@/lib/server/authz";
import { AppError } from "@/lib/server/errors";
import {
  createExpense,
  deleteExpense,
  exportExpensesCsv,
  getExpenseForEdit,
  recordPayment,
  updateExpense,
} from "@/lib/server/expenses";
import {
  acceptInvite,
  createGroup,
  createInvite,
  getGroupOverview,
  INVITE_TTL_MS,
  leaveGroup,
  listExpenses,
  listGroupsForUser,
  previewInvite,
} from "@/lib/server/groups";
import type { ExpenseInput } from "@/lib/validation";
import { testDb } from "./helpers/db";

let db: DB;
let cleanup: () => void;
let ana: string;
let ben: string;
let eve: string; // outsider
let groupId: string;
let expenseId: string;

const expense = (overrides: Partial<ExpenseInput> = {}): ExpenseInput => ({
  description: "Dinner",
  amount: "90.00",
  payerId: ana,
  date: "2026-05-01",
  category: "food",
  splitMode: "equal",
  participants: [
    { userId: ana, value: "" },
    { userId: ben, value: "" },
  ],
  ...overrides,
});

const notFound = expect.objectContaining({ code: "not_found" });

beforeAll(async () => {
  ({ db, cleanup } = await testDb());
  ana = await signUp(db, { name: "Ana", email: "ana@example.com", password: "correct horse 1" });
  ben = await signUp(db, { name: "Ben", email: "ben@example.com", password: "correct horse 2" });
  eve = await signUp(db, { name: "Eve", email: "eve@example.com", password: "correct horse 3" });
  groupId = await createGroup(db, ana, { name: "Trip", currency: "EUR" });
  const { token } = await createInvite(db, groupId, ana);
  await acceptInvite(db, token, ben);
  expenseId = await createExpense(db, ana, groupId, expense());
});

afterAll(() => cleanup());

describe("group membership is enforced", () => {
  it("members can read the group", async () => {
    const overview = await getGroupOverview(db, groupId, ben);
    expect(overview.members.map((m) => m.name)).toEqual(["Ana", "Ben"]);
    expect(overview.transfers).toEqual([
      expect.objectContaining({ fromId: ben, toId: ana, amount: 4500 }),
    ]);
  });

  it("requireMembership hides groups from non-members", async () => {
    await expect(requireMembership(db, groupId, eve)).rejects.toEqual(notFound);
    await expect(requireMembership(db, "missing", ana)).rejects.toEqual(notFound);
  });

  it("non-members cannot read, write or export", async () => {
    const attempts: Promise<unknown>[] = [
      getGroupOverview(db, groupId, eve),
      listExpenses(db, groupId, eve),
      createExpense(db, eve, groupId, expense({ payerId: eve })),
      updateExpense(db, eve, expenseId, expense()),
      deleteExpense(db, eve, expenseId),
      getExpenseForEdit(db, expenseId, eve),
      recordPayment(db, eve, groupId, { fromId: ben, toId: ana, amount: "1" }),
      exportExpensesCsv(db, groupId, eve),
      createInvite(db, groupId, eve),
      leaveGroup(db, groupId, eve),
    ];
    for (const attempt of attempts) await expect(attempt).rejects.toEqual(notFound);
    expect(await listGroupsForUser(db, eve)).toEqual([]);
  });

  it("payer and participants must be members", async () => {
    await expect(createExpense(db, ana, groupId, expense({ payerId: eve }))).rejects.toThrow(
      /member/,
    );
    await expect(
      createExpense(
        db,
        ana,
        groupId,
        expense({ participants: [{ userId: eve, value: "" }] }),
      ),
    ).rejects.toThrow(/member/);
    await expect(
      recordPayment(db, ana, groupId, { fromId: eve, toId: ana, amount: "5" }),
    ).rejects.toThrow(/member/);
  });
});

describe("expenses and settling up", () => {
  it("rejects percentages that do not add to 100", async () => {
    await expect(
      createExpense(
        db,
        ana,
        groupId,
        expense({
          splitMode: "percent",
          participants: [
            { userId: ana, value: "50" },
            { userId: ben, value: "49.99" },
          ],
        }),
      ),
    ).rejects.toThrow(/100%/);
  });

  it("stores remainder cents deterministically", async () => {
    const id = await createExpense(db, ben, groupId, expense({ amount: "0.01", payerId: ben }));
    const { shares } = await getExpenseForEdit(db, id, ana);
    expect(shares.reduce((a, s) => a + s.amount, 0)).toBe(1);
    await deleteExpense(db, ben, id);
  });

  it("settling up clears balances and is logged", async () => {
    await recordPayment(db, ben, groupId, { fromId: ben, toId: ana, amount: "45.00" });
    const overview = await getGroupOverview(db, groupId, ana);
    expect(overview.transfers).toEqual([]);
    expect(overview.balances.every((b) => b.balance === 0)).toBe(true);
    expect(overview.activity[0].summary).toMatch(/Ben paying Ana €45.00/);
  });

  it("edits re-split and log the change", async () => {
    await updateExpense(db, ben, expenseId, expense({ amount: "100.00" }));
    const overview = await getGroupOverview(db, groupId, ana);
    expect(overview.balances.find((b) => b.userId === ana)?.balance).toBe(500);
    expect(overview.activity[0].summary).toContain("€90.00 to €100.00");
  });

  it("exports CSV with one share column per person", async () => {
    const { csv } = await exportExpensesCsv(db, groupId, ben);
    expect(csv.split("\r\n")[0]).toBe(
      "Date,Description,Category,Paid by,Amount,Currency,Split,Share: Ana,Share: Ben",
    );
    expect(csv).toContain("2026-05-01,Dinner,Food & drink,Ana,100.00,EUR,Equally,50.00,50.00");
  });

  it("blocks leaving with an open balance", async () => {
    await expect(leaveGroup(db, groupId, ben)).rejects.toThrow(/Settle your balance/);
  });
});

describe("invites", () => {
  it("expired links are rejected", async () => {
    const { token } = await createInvite(db, groupId, ana, Date.now() - INVITE_TTL_MS - 1);
    await expect(previewInvite(db, token)).rejects.toThrow(/expired/);
    await expect(acceptInvite(db, token, eve)).rejects.toThrow(/expired/);
  });

  it("unknown tokens are rejected", async () => {
    await expect(acceptInvite(db, "nope", eve)).rejects.toEqual(notFound);
  });

  it("joining twice is harmless", async () => {
    const { token } = await createInvite(db, groupId, ana);
    expect(await acceptInvite(db, token, ben)).toBe(groupId);
    const overview = await getGroupOverview(db, groupId, ben);
    expect(overview.members).toHaveLength(2);
  });

  it("a double-submitted join adds one membership and one log entry", async () => {
    const dan = await signUp(db, { name: "Dan", email: "dan@example.com", password: "correct horse 4" });
    const g = await createGroup(db, ana, { name: "Book club", currency: "EUR" });
    const { token } = await createInvite(db, g, ana);
    await Promise.all([acceptInvite(db, token, dan), acceptInvite(db, token, dan)]);
    const overview = await getGroupOverview(db, g, dan);
    expect(overview.members.map((m) => m.name)).toEqual(["Ana", "Dan"]);
    expect(overview.activity.filter((a) => a.summary === "joined the group")).toHaveLength(1);
  });
});

describe("editing expenses that involve former members", () => {
  it("keeps people already on the expense but requires membership for newcomers", async () => {
    const carl = await signUp(db, { name: "Carl", email: "carl@example.com", password: "correct horse 5" });
    const g = await createGroup(db, ana, { name: "Flat", currency: "EUR" });
    const { token } = await createInvite(db, g, ana);
    await acceptInvite(db, token, carl);
    const both = [
      { userId: ana, value: "" },
      { userId: carl, value: "" },
    ];
    const id = await createExpense(db, ana, g, expense({ amount: "10.00", participants: both }));
    await recordPayment(db, carl, g, { fromId: carl, toId: ana, amount: "5.00" });
    await leaveGroup(db, g, carl);

    // Carl left, but he was already on this expense, so editing it still works.
    await updateExpense(db, ana, id, expense({ description: "Dinner (fixed)", amount: "12.00", participants: both }));
    const { shares } = await getExpenseForEdit(db, id, ana);
    expect(shares.find((s) => s.userId === carl)?.amount).toBe(600);

    // New people, as participant or payer, must be current members.
    await expect(
      updateExpense(db, ana, id, expense({ participants: [...both, { userId: eve, value: "" }] })),
    ).rejects.toThrow(/member/);
    await expect(updateExpense(db, ana, id, expense({ payerId: eve, participants: both }))).rejects.toThrow(
      /member/,
    );
    // A brand-new expense cannot include Carl any more.
    await expect(createExpense(db, ana, g, expense({ participants: both }))).rejects.toThrow(/member/);
  });
});

describe("authentication", () => {
  it("rejects duplicate emails", async () => {
    await expect(
      signUp(db, { name: "Ana 2", email: "ana@example.com", password: "whatever123" }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it("accepts the right password and rejects the wrong one with one message", async () => {
    expect((await signIn(db, { email: "ana@example.com", password: "correct horse 1" })).id).toBe(ana);
    await expect(signIn(db, { email: "ana@example.com", password: "nope" })).rejects.toThrow(
      "Email or password is incorrect",
    );
    await expect(signIn(db, { email: "ghost@example.com", password: "nope" })).rejects.toThrow(
      "Email or password is incorrect",
    );
  });

  it("locks an email out after repeated failures, then recovers", async () => {
    const now = Date.now();
    const creds = { email: "ben@example.com", password: "wrong" };
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      await expect(signIn(db, creds, now)).rejects.toThrow(/incorrect/);
    }
    await expect(
      signIn(db, { email: "ben@example.com", password: "correct horse 2" }, now),
    ).rejects.toThrow(/Too many failed attempts/);
    const later = now + LOCKOUT_MS + 1;
    const user = await signIn(db, { email: "ben@example.com", password: "correct horse 2" }, later);
    expect(user.id).toBe(ben);
  });

  it("uses a fixed window: refused attempts do not extend the lockout", async () => {
    const MIN = 60_000;
    const fay = await signUp(db, { name: "Fay", email: "fay@example.com", password: "correct horse 7" });
    const wrong = { email: "fay@example.com", password: "wrong" };
    const right = { email: "fay@example.com", password: "correct horse 7" };
    const t0 = Date.now();
    for (let i = 0; i < MAX_FAILED_LOGINS; i++) {
      await expect(signIn(db, wrong, t0)).rejects.toMatchObject({ code: "invalid" });
    }
    await expect(signIn(db, right, t0 + 5 * MIN)).rejects.toThrow("Try again in 10 minutes");
    await expect(signIn(db, right, t0 + 10 * MIN)).rejects.toThrow("Try again in 5 minutes");
    await expect(signIn(db, right, t0 + 15 * MIN - 1000)).rejects.toMatchObject({ code: "rate_limited" });

    const row = await db.query.loginThrottle.findFirst({ where: eq(loginThrottle.key, right.email) });
    expect(row?.windowStartedAt.getTime()).toBe(t0);

    expect((await signIn(db, right, t0 + 15 * MIN + 1000)).id).toBe(fay);
    expect(await db.query.loginThrottle.findFirst({ where: eq(loginThrottle.key, right.email) })).toBeUndefined();
  });

  it("counts parallel failed sign-ins atomically", async () => {
    const now = Date.now();
    const creds = { email: "eve@example.com", password: "wrong" };
    const first = await Promise.allSettled(
      Array.from({ length: MAX_FAILED_LOGINS }, () => signIn(db, creds, now)),
    );
    expect(first.map((r) => r.status === "rejected" && (r.reason as AppError).code)).toEqual(
      Array(MAX_FAILED_LOGINS).fill("invalid"),
    );
    const row = await db.query.loginThrottle.findFirst({ where: eq(loginThrottle.key, creds.email) });
    expect(row?.failures).toBe(MAX_FAILED_LOGINS);
    await expect(
      signIn(db, { email: "eve@example.com", password: "correct horse 3" }, now),
    ).rejects.toMatchObject({ code: "rate_limited" });

    // A larger burst lets exactly MAX_FAILED_LOGINS through to the password check.
    const burst = await Promise.allSettled(
      Array.from({ length: 12 }, () => signIn(db, { email: "burst@example.com", password: "x" }, now)),
    );
    const codes = burst.map((r) => (r.status === "rejected" ? (r.reason as AppError).code : "ok"));
    expect(codes.filter((c) => c === "invalid")).toHaveLength(MAX_FAILED_LOGINS);
    expect(codes.filter((c) => c === "rate_limited")).toHaveLength(12 - MAX_FAILED_LOGINS);
  });

  it("parallel sign-ups for one email produce one account and a clean conflict", async () => {
    const input = { name: "Racer", email: "race@example.com", password: "correct horse 6" };
    const results = await Promise.allSettled([signUp(db, input), signUp(db, input)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toMatchObject({ code: "conflict" });
    expect(await db.$count(users, eq(users.email, input.email))).toBe(1);
  });

  it("recognises the unique-constraint error the sign-up race relies on", async () => {
    const error = await db
      .insert(users)
      .values({ id: crypto.randomUUID(), name: "Dup", email: "ana@example.com", passwordHash: "x" })
      .then(
        () => null,
        (e: unknown) => e,
      );
    expect(isUniqueViolation(error)).toBe(true);
    expect(isUniqueViolation(new Error("something else"))).toBe(false);
  });

  it("sessions validate, expire and can be revoked", async () => {
    const now = Date.now();
    const { token } = await createSession(db, ana, now);
    expect((await validateSessionToken(db, token, now))?.id).toBe(ana);
    expect(await validateSessionToken(db, token + "x", now)).toBeNull();
    expect(await validateSessionToken(db, token, now + SESSION_TTL_MS + 1)).toBeNull();

    const second = await createSession(db, ana, now);
    await invalidateSession(db, second.token);
    expect(await validateSessionToken(db, second.token, now)).toBeNull();
  });
});
