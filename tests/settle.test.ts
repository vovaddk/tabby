import { describe, expect, it } from "vitest";
import { computeBalances, LedgerError, simplifyDebts, type Balances } from "@/lib/settle";

const net = (b: Balances) => [...b.values()].reduce((a, v) => a + v, 0);

/** Applies transfers to balances; a correct settlement leaves everyone at zero. */
function settle(balances: Balances, transfers: ReturnType<typeof simplifyDebts>) {
  const after = new Map(balances);
  for (const t of transfers) {
    after.set(t.fromId, (after.get(t.fromId) ?? 0) + t.amount);
    after.set(t.toId, (after.get(t.toId) ?? 0) - t.amount);
  }
  return after;
}

describe("computeBalances", () => {
  it("credits the payer and debits each share", () => {
    const b = computeBalances([
      {
        payerId: "ana",
        amount: 9000,
        shares: [
          { userId: "ana", amount: 3000 },
          { userId: "ben", amount: 3000 },
          { userId: "cy", amount: 3000 },
        ],
      },
    ]);
    expect(Object.fromEntries(b)).toEqual({ ana: 6000, ben: -3000, cy: -3000 });
    expect(net(b)).toBe(0);
  });

  it("payments move balances toward zero", () => {
    const b = computeBalances(
      [{ payerId: "ana", amount: 1000, shares: [{ userId: "ben", amount: 1000 }] }],
      [{ fromId: "ben", toId: "ana", amount: 1000 }],
    );
    expect(Object.fromEntries(b)).toEqual({ ana: 0, ben: 0 });
  });

  it("includes members with no activity at zero", () => {
    expect(computeBalances([], [], ["x"]).get("x")).toBe(0);
  });

  it("rejects corrupt expenses whose shares do not add up", () => {
    expect(() =>
      computeBalances([{ payerId: "a", amount: 100, shares: [{ userId: "b", amount: 99 }] }]),
    ).toThrow(LedgerError);
  });
});

describe("simplifyDebts", () => {
  it("collapses a chain into one transfer", () => {
    // a owes b 10, b owes c 10, so a pays c 10 directly
    const balances: Balances = new Map([
      ["a", -1000],
      ["b", 0],
      ["c", 1000],
    ]);
    expect(simplifyDebts(balances)).toEqual([{ fromId: "a", toId: "c", amount: 1000 }]);
  });

  it("matches the largest debtor with the largest creditor", () => {
    const balances: Balances = new Map([
      ["a", 5000],
      ["b", 2000],
      ["c", -4000],
      ["d", -3000],
    ]);
    expect(simplifyDebts(balances)).toEqual([
      { fromId: "c", toId: "a", amount: 4000 },
      { fromId: "d", toId: "b", amount: 2000 },
      { fromId: "d", toId: "a", amount: 1000 },
    ]);
  });

  it("returns nothing when everyone is settled", () => {
    expect(
      simplifyDebts(
        new Map([
          ["a", 0],
          ["b", 0],
        ]),
      ),
    ).toEqual([]);
  });

  it("refuses balances that do not net to zero", () => {
    expect(() => simplifyDebts(new Map([["a", 1]]))).toThrow(/net to zero/);
  });

  it("invariants hold for random ledgers", () => {
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    for (let run = 0; run < 500; run++) {
      const ids = Array.from({ length: 2 + rand(9) }, (_, i) => `p${i}`);
      const expenses = Array.from({ length: rand(15) }, () => {
        const amount = 1 + rand(50000);
        const owers = ids.filter(() => rand(2) === 1);
        const split = owers.length ? owers : [ids[0]];
        const base = Math.floor(amount / split.length);
        const shares = split.map((userId, i) => ({
          userId,
          amount: base + (i < amount - base * split.length ? 1 : 0),
        }));
        return { payerId: ids[rand(ids.length)], amount, shares };
      });
      const balances = computeBalances(expenses, [], ids);
      expect(net(balances)).toBe(0);

      const transfers = simplifyDebts(balances);
      const nonZero = [...balances.values()].filter((v) => v !== 0).length;
      // Everyone ends at exactly zero, with at most n - 1 transfers.
      expect([...settle(balances, transfers).values()].every((v) => v === 0)).toBe(true);
      expect(transfers.length).toBeLessThanOrEqual(Math.max(0, nonZero - 1));
      for (const t of transfers) {
        expect(t.fromId).not.toBe(t.toId);
        expect(t.amount).toBeGreaterThan(0);
        // Money only flows from people who owe to people who are owed.
        expect(balances.get(t.fromId)!).toBeLessThan(0);
        expect(balances.get(t.toId)!).toBeGreaterThan(0);
      }
      const paid = transfers.reduce((a, t) => a + t.amount, 0);
      const owed = [...balances.values()].filter((v) => v > 0).reduce((a, v) => a + v, 0);
      expect(paid).toBe(owed);
      expect(simplifyDebts(balances)).toEqual(transfers);
    }
  });
});
