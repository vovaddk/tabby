import { z } from "zod";
import { CATEGORIES, SPLIT_MODES } from "./constants";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address" }).max(254));

export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(60, "Keep your name under 60 characters"),
  email,
  password: z
    .string()
    .min(10, "Use at least 10 characters")
    .max(200, "Use at most 200 characters"),
});

export const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password").max(200),
});

const SUPPORTED_CURRENCIES = new Set(Intl.supportedValuesOf("currency"));

export const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((c) => SUPPORTED_CURRENCIES.has(c), "Pick a valid ISO 4217 currency code");

export const groupSchema = z.object({
  name: z.string().trim().min(1, "Name the group").max(60, "Keep the name under 60 characters"),
  currency: currencySchema,
});

const id = z.string().min(1).max(64);
const decimal = z.string().trim().max(32);

export const expenseSchema = z.object({
  description: z
    .string()
    .trim()
    .min(1, "Describe the expense")
    .max(120, "Keep the description under 120 characters"),
  amount: decimal.min(1, "Enter an amount"),
  payerId: id,
  date: z.iso.date({ error: "Pick a date" }),
  category: z.enum(CATEGORIES, { error: "Pick a category" }),
  splitMode: z.enum(SPLIT_MODES, { error: "Pick how to split" }),
  participants: z
    .array(z.object({ userId: id, value: decimal }))
    .min(1, "Choose at least one person to split with")
    .max(100),
});
export type ExpenseInput = z.infer<typeof expenseSchema>;

export const paymentSchema = z.object({
  fromId: id,
  toId: id,
  amount: decimal.min(1, "Enter an amount"),
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export const expenseFiltersSchema = z.object({
  q: z.string().trim().max(120).optional().catch(undefined),
  category: z.enum(CATEGORIES).optional().catch(undefined),
  payer: id.optional().catch(undefined),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
});
export type ExpenseFilters = z.infer<typeof expenseFiltersSchema>;

/** First message per field, ready for inline form errors. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "form";
    out[key] ??= issue.message;
  }
  return out;
}
