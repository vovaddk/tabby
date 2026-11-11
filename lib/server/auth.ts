import { hash, verify } from "@node-rs/argon2";
import { sha256 } from "@oslojs/crypto/sha2";
import { encodeBase32LowerCaseNoPadding, encodeHexLowerCase } from "@oslojs/encoding";
import { eq, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { loginThrottle, sessions, users } from "@/db/schema";
import { AppError } from "./errors";

const DAY = 24 * 60 * 60 * 1000;
export const SESSION_TTL_MS = 30 * DAY;
const SESSION_RENEW_WITHIN_MS = 15 * DAY;

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MS = 15 * 60 * 1000;

// OWASP minimum for argon2id: 19 MiB memory, 2 iterations, 1 lane.
const ARGON2 = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

// Verified against when the email is unknown, so both paths cost the same time.
let dummyHash: Promise<string> | undefined;

export function hashPassword(password: string) {
  return hash(password, ARGON2);
}

export function randomToken(bytes = 20): string {
  return encodeBase32LowerCaseNoPadding(crypto.getRandomValues(new Uint8Array(bytes)));
}

export function hashToken(token: string): string {
  return encodeHexLowerCase(sha256(new TextEncoder().encode(token)));
}

export async function signUp(
  db: DB,
  input: { name: string; email: string; password: string },
) {
  const existing = await db.query.users.findFirst({ where: eq(users.email, input.email) });
  if (existing) throw emailTaken();
  const id = crypto.randomUUID();
  try {
    await db.insert(users).values({
      id,
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
    });
  } catch (error) {
    // Two sign-ups for one email can both pass the check above; the unique index decides.
    if (isUniqueViolation(error)) throw emailTaken();
    throw error;
  }
  return id;
}

function emailTaken() {
  return new AppError("conflict", "An account with this email already exists", {
    email: "An account with this email already exists",
  });
}

/** SQLite unique-constraint failure, whether or not Drizzle wrapped the driver error. */
export function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    const code = (e as { code?: unknown }).code;
    if (code === "SQLITE_CONSTRAINT_UNIQUE" || /UNIQUE constraint failed/.test(e.message)) return true;
  }
  return false;
}

/**
 * Checks credentials with a fixed-window, per-email lockout. The first attempt
 * opens a LOCKOUT_MS window; once MAX_FAILED_LOGINS attempts in that window
 * have failed, further attempts are refused (even with the right password)
 * until the window ends. Refused attempts never extend the window, so nobody
 * can keep an account locked by trickling guesses.
 *
 * Every attempt is counted atomically in SQL *before* the password check, so
 * parallel guesses cannot read the same old count and slip past the limit.
 * A successful sign-in clears the counter.
 */
export async function signIn(
  db: DB,
  input: { email: string; password: string },
  now = Date.now(),
) {
  const expiredBefore = now - LOCKOUT_MS;
  // SQLite evaluates every SET expression against the old row, so both CASEs agree.
  const windowExpired = sql`${loginThrottle.windowStartedAt} <= ${expiredBefore}`;
  const [attempt] = await db
    .insert(loginThrottle)
    .values({ key: input.email, failures: 1, windowStartedAt: new Date(now) })
    .onConflictDoUpdate({
      target: loginThrottle.key,
      set: {
        failures: sql`case when ${windowExpired} then 1 else ${loginThrottle.failures} + 1 end`,
        windowStartedAt: sql`case when ${windowExpired} then ${now} else ${loginThrottle.windowStartedAt} end`,
      },
    })
    .returning({ failures: loginThrottle.failures, windowStartedAt: loginThrottle.windowStartedAt });

  if (attempt.failures > MAX_FAILED_LOGINS) {
    const msLeft = attempt.windowStartedAt.getTime() + LOCKOUT_MS - now;
    const minutes = Math.max(1, Math.ceil(msLeft / 60000));
    throw new AppError(
      "rate_limited",
      `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    );
  }

  const user = await db.query.users.findFirst({ where: eq(users.email, input.email) });
  dummyHash ??= hashPassword("not-a-real-password");
  const valid = await verify(user?.passwordHash ?? (await dummyHash), input.password);

  if (!user || !valid) throw new AppError("invalid", "Email or password is incorrect");

  await db.delete(loginThrottle).where(eq(loginThrottle.key, input.email));
  return { id: user.id, name: user.name, email: user.email };
}

export async function createSession(db: DB, userId: string, now = Date.now()) {
  const token = randomToken();
  const expiresAt = new Date(now + SESSION_TTL_MS);
  await db.insert(sessions).values({ id: hashToken(token), userId, expiresAt });
  return { token, expiresAt };
}

export type SessionUser = { id: string; name: string; email: string };

/** Returns the user for a valid token, sliding the expiry forward when it is close. */
export async function validateSessionToken(db: DB, token: string, now = Date.now()) {
  const id = hashToken(token);
  const [row] = await db
    .select({ session: sessions, user: { id: users.id, name: users.name, email: users.email } })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, id))
    .limit(1);
  if (!row) return null;

  if (now >= row.session.expiresAt.getTime()) {
    await db.delete(sessions).where(eq(sessions.id, id));
    return null;
  }
  if (row.session.expiresAt.getTime() - now < SESSION_RENEW_WITHIN_MS) {
    await db
      .update(sessions)
      .set({ expiresAt: new Date(now + SESSION_TTL_MS) })
      .where(eq(sessions.id, id));
  }
  return row.user satisfies SessionUser;
}

export async function invalidateSession(db: DB, token: string) {
  await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
}
