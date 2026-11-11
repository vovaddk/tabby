import "server-only";
import { createDb, type DB } from "./client";

const globalForDb = globalThis as unknown as { tabbyDb?: DB };

// Reuse one client across dev hot reloads.
export const db: DB =
  globalForDb.tabbyDb ??
  (globalForDb.tabbyDb = createDb(
    process.env.DATABASE_URL ?? "file:tabby.db",
    process.env.DATABASE_AUTH_TOKEN,
  ));
