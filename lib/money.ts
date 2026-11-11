/**
 * Money math. Pure: no framework, no I/O.
 *
 * Every amount is an integer count of the currency's minor unit (cents for EUR,
 * yen for JPY). Floats only appear while parsing user input and never in sums.
 */

import type { SplitMode } from "./constants";

export type { SplitMode };

export interface SplitInput {
  userId: string;
  /**
   * Meaning depends on the mode:
   * equal: ignored, exact: minor units, percent: basis points (1% = 100),
   * shares: positive integer share count.
   */
  weight: number;
}

export interface Share {
  userId: string;
  amount: number;
}

export class MoneyError extends Error {
  override name = "MoneyError";
}

/** Upper bound keeps every product in allocate() far below 2^53. */
export const MAX_AMOUNT = 1_000_000_000_00; // 1 billion major units

const PERCENT_TOTAL_BP = 100_00;

export function minorDigits(currency: string): number {
  return (
    new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
      .maximumFractionDigits ?? 2
  );
}

/**
 * Parses a decimal string ("12", "12.5", "12,50", "1,234.50") into minor units
 * without floating point. Returns null when the input is not a valid
 * non-negative amount, uses commas ambiguously, or has more decimals than the
 * currency allows.
 */
export function parseAmount(input: string, currency: string): number | null {
  const digits = minorDigits(currency);
  let cleaned = input.trim().replace(/[\s_]/g, "");
  if (/^\d+,\d{1,2}$/.test(cleaned)) {
    // "12,50": a lone comma with 1-2 digits after it is a decimal comma.
    cleaned = cleaned.replace(",", ".");
  } else if (cleaned.includes(",")) {
    // Otherwise commas are only accepted as well-formed thousands separators.
    if (!/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(cleaned)) return null;
    cleaned = cleaned.replace(/,/g, "");
  }
  const match = /^(\d+)(?:\.(\d*))?$/.exec(cleaned);
  if (!match) return null;
  const [, whole, frac = ""] = match;
  if (frac.length > digits) return null;
  const minor = Number(whole + frac.padEnd(digits, "0"));
  if (!Number.isSafeInteger(minor) || minor > MAX_AMOUNT) return null;
  return minor;
}

/** Parses a percentage like "33.33" into basis points (3333). Max 2 decimals. */
export function parsePercent(input: string): number | null {
  const match = /^(\d{1,3})(?:\.(\d{0,2}))?$/.exec(input.trim());
  if (!match) return null;
  const bp = Number(match[1] + (match[2] ?? "").padEnd(2, "0"));
  return bp <= PERCENT_TOTAL_BP ? bp : null;
}

/**
 * Parses one person's raw split input into the weight splitExpense expects.
 * Blank exact/percent fields count as zero. Returns null for invalid input.
 */
export function parseSplitValue(mode: SplitMode, raw: string, currency: string): number | null {
  const value = raw.trim();
  switch (mode) {
    case "equal":
      return 1;
    case "exact":
      return parseAmount(value || "0", currency);
    case "percent":
      return parsePercent(value || "0");
    case "shares":
      return /^\d{1,4}$/.test(value) && Number(value) >= 1 ? Number(value) : null;
  }
}

export function formatMoney(minor: number, currency: string, locale = "en"): string {
  const digits = minorDigits(currency);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(minor / 10 ** digits);
}

/** Minor units to a plain decimal string ("1234.50"), for inputs and CSV. */
export function toDecimalString(minor: number, currency: string): string {
  const digits = minorDigits(currency);
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  if (digits === 0) return sign + String(abs);
  const s = String(abs).padStart(digits + 1, "0");
  return `${sign}${s.slice(0, -digits)}.${s.slice(-digits)}`;
}

/**
 * Splits `total` proportionally to `weights` using the largest-remainder method.
 * Each part gets floor(total * w / sum); the leftover units go one each to the
 * parts with the largest fractional remainders, ties broken by lower index.
 * The result always sums to exactly `total`.
 */
export function allocate(total: number, weights: readonly number[]): number[] {
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new MoneyError("Total must be a non-negative integer of minor units");
  }
  if (weights.length === 0) throw new MoneyError("Nothing to split between");
  if (weights.some((w) => !Number.isSafeInteger(w) || w < 0)) {
    throw new MoneyError("Weights must be non-negative integers");
  }
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) throw new MoneyError("Weights must not all be zero");

  // BigInt keeps total * weight exact even for large share counts.
  const bigTotal = BigInt(total);
  const bigSum = BigInt(sum);
  const parts = weights.map((w) => {
    const product = bigTotal * BigInt(w);
    return { base: Number(product / bigSum), rem: product % bigSum };
  });

  let leftover = total - parts.reduce((a, p) => a + p.base, 0);
  const order = parts
    .map((p, i) => ({ i, rem: p.rem }))
    .sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1));
  const result = parts.map((p) => p.base);
  for (const { i } of order) {
    if (leftover === 0) break;
    result[i] += 1;
    leftover -= 1;
  }
  return result;
}

/** Resolves a split into exact per-person amounts that sum to `total`. */
export function splitExpense(
  total: number,
  mode: SplitMode,
  inputs: readonly SplitInput[],
): Share[] {
  if (!Number.isSafeInteger(total) || total <= 0) {
    throw new MoneyError("Amount must be greater than zero");
  }
  if (inputs.length === 0) throw new MoneyError("Choose at least one person");
  if (new Set(inputs.map((i) => i.userId)).size !== inputs.length) {
    throw new MoneyError("Each person can appear only once");
  }

  const weights = inputs.map((i) => i.weight);
  let amounts: number[];
  switch (mode) {
    case "equal":
      amounts = allocate(total, inputs.map(() => 1));
      break;
    case "exact": {
      if (weights.some((w) => !Number.isSafeInteger(w) || w < 0)) {
        throw new MoneyError("Exact amounts must be zero or more");
      }
      const sum = weights.reduce((a, b) => a + b, 0);
      if (sum !== total) {
        throw new MoneyError("Exact amounts must add up to the full expense amount");
      }
      amounts = [...weights];
      break;
    }
    case "percent": {
      const sum = weights.reduce((a, b) => a + b, 0);
      if (sum !== PERCENT_TOTAL_BP) {
        throw new MoneyError(
          `Percentages add up to ${(sum / 100).toFixed(2)}%, they must add up to 100%`,
        );
      }
      amounts = allocate(total, weights);
      break;
    }
    case "shares":
      if (weights.some((w) => !Number.isSafeInteger(w) || w <= 0)) {
        throw new MoneyError("Shares must be whole numbers of at least 1");
      }
      amounts = allocate(total, weights);
      break;
    default: {
      const never: never = mode;
      throw new MoneyError(`Unknown split mode ${String(never)}`);
    }
  }
  return inputs.map((input, i) => ({ userId: input.userId, amount: amounts[i] }));
}
