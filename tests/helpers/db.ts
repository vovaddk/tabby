import { mkdirSync } from "node:fs";
import path from "node:path";
import { createDb, migrateDb } from "@/db/client";

const dir = path.join(process.cwd(), ".tmp");

/** Fresh migrated SQLite file per call. Files are wiped by tests/global-setup.ts on the next run. */
export async function testDb() {
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `test-${crypto.randomUUID()}.db`);
  const db = createDb(`file:${file}`);
  await migrateDb(db);
  return {
    db,
    // Windows keeps the file locked briefly after close, so deletion waits for the next run.
    cleanup: () => db.$client.close(),
  };
}
