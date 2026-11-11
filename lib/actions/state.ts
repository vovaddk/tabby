import { z } from "zod";
import { AppError } from "@/lib/server/errors";
import { fieldErrors } from "@/lib/validation";

export type ActionState = {
  error?: string;
  fields?: Record<string, string>;
  ok?: boolean;
  /** Free-form result data, e.g. a freshly created invite token. */
  data?: string;
  /** Echo of non-secret inputs so a failed form keeps what the user typed. */
  values?: Record<string, string>;
};

/** Converts known, user-safe errors into form state. Anything else is rethrown. */
export function toActionState(error: unknown): ActionState {
  if (error instanceof AppError) return { error: error.message, fields: error.fields };
  if (error instanceof z.ZodError) {
    const fields = fieldErrors(error);
    return { error: "Check the highlighted fields", fields };
  }
  throw error;
}

/** Only same-site relative paths, so `?next=` cannot redirect off-site. */
export function safeNext(value: FormDataEntryValue | null, fallback = "/dashboard") {
  const s = typeof value === "string" ? value : "";
  // Browsers strip tabs/newlines and treat "\" as "/", so prefix checks alone allow "/\t/evil.com".
  if (!s.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(s)) return fallback;
  const url = new URL(s, "http://tabby.invalid");
  return url.origin === "http://tabby.invalid" ? url.pathname + url.search + url.hash : fallback;
}
