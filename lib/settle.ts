/**
 * Balances and debt simplification. Pure: no framework, no I/O.
 *
 * A balance is the net position of one member in minor units:
 * positive means the group owes them, negative means they owe the group.
 */

export interface LedgerExpense {
  payerId: string;
  amount: number;
  shares: readonly { userId: string; amount: number }[];
}

export interface LedgerPayment {
  fromId: string;
  toId: string;
  amount: number;
}

export interface Transfer {
  fromId: string;
  toId: string;
  amount: number;
}

export type Balances = Map<string, number>;

export class LedgerError extends Error {
  override name = "LedgerError";
}

function add(balances: Balances, userId: string, delta: number) {
  balances.set(userId, (balances.get(userId) ?? 0) + delta);
}

/**
 * Net balance per person. Paying an expense credits the payer with the full
 * amount; each share debits its owner. A payment from A to B credits A
 * (they paid off debt) and debits B (they received money).
 */
export function computeBalances(
  expenses: readonly LedgerExpense[],
  payments: readonly LedgerPayment[] = [],
  memberIds: readonly string[] = [],
): Balances {
  const balances: Balances = new Map(memberIds.map((id) => [id, 0]));
  for (const e of expenses) {
    const shareSum = e.shares.reduce((a, s) => a + s.amount, 0);
    if (shareSum !== e.amount) {
      throw new LedgerError("Expense shares do not add up to the expense amount");
    }
    add(balances, e.payerId, e.amount);
    for (const s of e.shares) add(balances, s.userId, -s.amount);
  }
  for (const p of payments) {
    add(balances, p.fromId, p.amount);
    add(balances, p.toId, -p.amount);
  }
  return balances;
}

/**
 * Turns balances into a short list of "who pays whom".
 *
 * Greedy: repeatedly match the person owed the most with the person who owes
 * the most and transfer the smaller of the two amounts. Each step settles at
 * least one person, so the result has at most n - 1 transfers. Ties are broken
 * by user id so the output is stable between page loads.
 */
export function simplifyDebts(balances: Balances): Transfer[] {
  let total = 0;
  for (const v of balances.values()) {
    if (!Number.isSafeInteger(v)) throw new LedgerError("Balances must be integers");
    total += v;
  }
  if (total !== 0) throw new LedgerError(`Balances must net to zero, got ${total}`);

  const byAmountThenId = (a: [string, number], b: [string, number]) =>
    b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

  const creditors = [...balances].filter(([, v]) => v > 0);
  const debtors = [...balances].filter(([, v]) => v < 0).map(([id, v]): [string, number] => [id, -v]);
  const transfers: Transfer[] = [];

  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort(byAmountThenId);
    debtors.sort(byAmountThenId);
    const creditor = creditors[0];
    const debtor = debtors[0];
    const amount = Math.min(creditor[1], debtor[1]);
    transfers.push({ fromId: debtor[0], toId: creditor[0], amount });
    creditor[1] -= amount;
    debtor[1] -= amount;
    if (creditor[1] === 0) creditors.shift();
    if (debtor[1] === 0) debtors.shift();
  }
  return transfers;
}
