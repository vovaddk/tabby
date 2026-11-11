import { describe, expect, it } from "vitest";
import {
  allocate,
  formatMoney,
  MoneyError,
  parseAmount,
  parsePercent,
  parseSplitValue,
  splitExpense,
  toDecimalString,
} from "@/lib/money";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const amounts = (shares: { amount: number }[]) => shares.map((s) => s.amount);
const people = (n: number, weight = 1) =>
  Array.from({ length: n }, (_, i) => ({ userId: `u${i}`, weight }));

describe("parseAmount", () => {
  it("parses decimals into minor units without float error", () => {
    expect(parseAmount("12", "EUR")).toBe(1200);
    expect(parseAmount("12.5", "EUR")).toBe(1250);
    expect(parseAmount("0.10", "EUR")).toBe(10);
    expect(parseAmount("1,234.56", "USD")).toBe(123456);
    // 19.99 * 100 is 1998.9999999999998 in floating point
    expect(parseAmount("19.99", "EUR")).toBe(1999);
  });

  it("reads a lone comma before 1-2 digits as a decimal comma", () => {
    expect(parseAmount("12,50", "EUR")).toBe(1250);
    expect(parseAmount("12,5", "EUR")).toBe(1250);
    expect(parseAmount("1 234,50", "EUR")).toBe(123450);
    expect(parseAmount("12.50", "EUR")).toBe(1250);
  });

  it("accepts only well-formed thousands separators", () => {
    expect(parseAmount("1,234.50", "EUR")).toBe(123450);
    expect(parseAmount("1,234", "EUR")).toBe(123400);
    expect(parseAmount("1,234,567.89", "EUR")).toBe(123456789);
  });

  it("rejects ambiguous comma use instead of guessing", () => {
    for (const bad of ["1,23,4", "12,345,6", ",50", "1,2345", "12,50.00", "1,,234", "12,"]) {
      expect(parseAmount(bad, "EUR")).toBeNull();
    }
  });

  it("respects the currency's minor unit", () => {
    expect(parseAmount("1500", "JPY")).toBe(1500);
    expect(parseAmount("15.5", "JPY")).toBeNull();
    expect(parseAmount("1.234", "KWD")).toBe(1234);
  });

  it("rejects malformed, negative and too-precise input", () => {
    for (const bad of ["", "abc", "-5", "1.2.3", "1.234", "1e5", " . "]) {
      expect(parseAmount(bad, "EUR")).toBeNull();
    }
  });

  it("rejects absurdly large amounts", () => {
    expect(parseAmount("99999999999999", "EUR")).toBeNull();
  });
});

describe("parsePercent", () => {
  it("parses into basis points", () => {
    expect(parsePercent("33.33")).toBe(3333);
    expect(parsePercent("50")).toBe(5000);
    expect(parsePercent("100")).toBe(10000);
    expect(parsePercent("0.5")).toBe(50);
  });
  it("rejects more than 100% or more than 2 decimals", () => {
    expect(parsePercent("100.01")).toBeNull();
    expect(parsePercent("12.345")).toBeNull();
    expect(parsePercent("-1")).toBeNull();
  });
});

describe("parseSplitValue", () => {
  it("reads each mode's raw input", () => {
    expect(parseSplitValue("equal", "anything", "EUR")).toBe(1);
    expect(parseSplitValue("exact", "12.30", "EUR")).toBe(1230);
    expect(parseSplitValue("exact", "", "EUR")).toBe(0);
    expect(parseSplitValue("percent", "12.5", "EUR")).toBe(1250);
    expect(parseSplitValue("shares", "3", "EUR")).toBe(3);
  });
  it("rejects invalid shares", () => {
    for (const bad of ["0", "1.5", "-1", "", "abc", "12345"]) {
      expect(parseSplitValue("shares", bad, "EUR")).toBeNull();
    }
  });
});

describe("allocate", () => {
  it("gives remainder cents to the largest fractional parts, then lowest index", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(1, [1, 1, 1])).toEqual([1, 0, 0]);
    expect(allocate(2, [1, 1, 1])).toEqual([1, 1, 0]);
    expect(allocate(100, [1, 2, 3])).toEqual([17, 33, 50]);
  });

  it("never loses or invents a cent (randomised)", () => {
    let seed = 42;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    for (let i = 0; i < 2000; i++) {
      const total = rand(10_000_000);
      const weights = Array.from({ length: 1 + rand(12) }, () => rand(1000));
      if (sum(weights) === 0) weights[0] = 1;
      const parts = allocate(total, weights);
      expect(sum(parts)).toBe(total);
      parts.forEach((p, j) => {
        const exact = (total * weights[j]) / sum(weights);
        expect(Math.abs(p - exact)).toBeLessThan(1);
      });
    }
  });

  it("is deterministic", () => {
    expect(allocate(1001, [3, 3, 3, 1])).toEqual(allocate(1001, [3, 3, 3, 1]));
  });

  it("rejects invalid input", () => {
    expect(() => allocate(-1, [1])).toThrow(MoneyError);
    expect(() => allocate(1.5, [1])).toThrow(MoneyError);
    expect(() => allocate(100, [])).toThrow(MoneyError);
    expect(() => allocate(100, [0, 0])).toThrow(MoneyError);
    expect(() => allocate(100, [1, -1])).toThrow(MoneyError);
  });
});

describe("splitExpense", () => {
  it("equal: splits 10.00 three ways as 3.34 / 3.33 / 3.33", () => {
    expect(amounts(splitExpense(1000, "equal", people(3)))).toEqual([334, 333, 333]);
  });

  it("equal: one cent between many people", () => {
    expect(amounts(splitExpense(1, "equal", people(4)))).toEqual([1, 0, 0, 0]);
  });

  it("exact: accepts amounts that add up", () => {
    const shares = splitExpense(1000, "exact", [
      { userId: "a", weight: 250 },
      { userId: "b", weight: 750 },
    ]);
    expect(amounts(shares)).toEqual([250, 750]);
  });

  it("exact: rejects amounts that do not add up", () => {
    expect(() =>
      splitExpense(1000, "exact", [
        { userId: "a", weight: 250 },
        { userId: "b", weight: 700 },
      ]),
    ).toThrow(/add up/);
  });

  it("percent: 33.33 / 33.33 / 33.34 of 100.00", () => {
    const shares = splitExpense(10000, "percent", [
      { userId: "a", weight: 3333 },
      { userId: "b", weight: 3333 },
      { userId: "c", weight: 3334 },
    ]);
    expect(amounts(shares)).toEqual([3333, 3333, 3334]);
  });

  it("percent: distributes remainder cents on awkward totals", () => {
    const shares = splitExpense(1001, "percent", [
      { userId: "a", weight: 5000 },
      { userId: "b", weight: 5000 },
    ]);
    expect(amounts(shares)).toEqual([501, 500]);
  });

  it.each([[[3333, 3333, 3333]], [[5000, 5001]], [[10000, 1]], [[0, 0]]])(
    "percent: rejects percentages that do not sum to 100 (%j)",
    (weights) => {
      const inputs = weights.map((weight, i) => ({ userId: `u${i}`, weight }));
      expect(() => splitExpense(1000, "percent", inputs)).toThrow(/100%/);
    },
  );

  it("shares: 1 / 2 / 3 shares of 100.00", () => {
    const shares = splitExpense(10000, "shares", [
      { userId: "a", weight: 1 },
      { userId: "b", weight: 2 },
      { userId: "c", weight: 3 },
    ]);
    expect(amounts(shares)).toEqual([1667, 3333, 5000]);
  });

  it("shares: rejects zero or fractional shares", () => {
    expect(() => splitExpense(100, "shares", [{ userId: "a", weight: 0 }])).toThrow(MoneyError);
    expect(() => splitExpense(100, "shares", [{ userId: "a", weight: 1.5 }])).toThrow(MoneyError);
  });

  it("rejects empty, duplicate and non-positive splits", () => {
    expect(() => splitExpense(100, "equal", [])).toThrow(MoneyError);
    expect(() => splitExpense(0, "equal", people(2))).toThrow(MoneyError);
    expect(() =>
      splitExpense(100, "equal", [
        { userId: "a", weight: 1 },
        { userId: "a", weight: 1 },
      ]),
    ).toThrow(/once/);
  });

  it("every mode sums exactly to the total", () => {
    const pct = [1429, 1429, 1428, 1428, 1428, 1429, 1429];
    for (const total of [1, 7, 99, 100, 101, 12345, 99999]) {
      expect(sum(amounts(splitExpense(total, "equal", people(7))))).toBe(total);
      expect(sum(amounts(splitExpense(total, "shares", people(6, 3))))).toBe(total);
      const percentInputs = pct.map((weight, i) => ({ userId: `u${i}`, weight }));
      expect(sum(amounts(splitExpense(total, "percent", percentInputs)))).toBe(total);
    }
  });
});

describe("formatting", () => {
  it("formats minor units per currency", () => {
    expect(formatMoney(123456, "EUR")).toBe("€1,234.56");
    expect(formatMoney(-500, "USD")).toBe("-$5.00");
    expect(formatMoney(1500, "JPY")).toBe("¥1,500");
  });
  it("renders plain decimal strings", () => {
    expect(toDecimalString(5, "EUR")).toBe("0.05");
    expect(toDecimalString(-1234, "EUR")).toBe("-12.34");
    expect(toDecimalString(1500, "JPY")).toBe("1500");
  });
});
