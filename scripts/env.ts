import { existsSync } from "node:fs";

// Next.js loads .env itself; standalone scripts need to do it explicitly.
for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

export const DATABASE_URL = process.env.DATABASE_URL ?? "file:tabby.db";
export const DATABASE_AUTH_TOKEN = process.env.DATABASE_AUTH_TOKEN;
