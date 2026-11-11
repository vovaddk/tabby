import { rmSync } from "node:fs";
import { createDb, migrateDb } from "../db/client";
import { DATABASE_AUTH_TOKEN, DATABASE_URL } from "./env";

// --reset deletes a local database file first. Used for throwaway e2e databases only.
if (process.argv.includes("--reset")) {
  if (!DATABASE_URL.startsWith("file:")) {
    throw new Error("--reset only works with local file: databases");
  }
  const file = DATABASE_URL.slice("file:".length);
  for (const suffix of ["", "-journal", "-wal", "-shm"]) rmSync(file + suffix, { force: true });
  console.log(`Removed ${file}`);
}

const db = createDb(DATABASE_URL, DATABASE_AUTH_TOKEN);
await migrateDb(db);
console.log(`Migrated ${DATABASE_URL}`);
