import { formatMoney } from "@/lib/money";

/**
 * Diverging bar chart around a zero axis: owed to the right, owing to the left.
 * Bars are decorative; each row also states the balance in words.
 */
export function BalanceChart({
  balances,
  currency,
  currentUserId,
}: {
  balances: { userId: string; name: string; balance: number }[];
  currency: string;
  currentUserId: string;
}) {
  const max = Math.max(1, ...balances.map((b) => Math.abs(b.balance)));
  return (
    <ul className="grid gap-3" aria-label="Balances">
      {balances.map((b) => {
        const pct = (Math.abs(b.balance) / max) * 100;
        const you = b.userId === currentUserId;
        const words =
          b.balance === 0
            ? "settled up"
            : b.balance > 0
              ? `is owed ${formatMoney(b.balance, currency)}`
              : `owes ${formatMoney(-b.balance, currency)}`;
        return (
          <li key={b.userId} className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold">
                {b.name}
                {you && <span className="font-normal text-muted"> (you)</span>}
              </span>
              <span
                className={`amount font-semibold ${b.balance > 0 ? "text-owed" : b.balance < 0 ? "text-owe" : "text-muted"}`}
              >
                <span className="sr-only">{words}</span>
                <span aria-hidden="true">
                  {b.balance > 0 ? "+" : ""}
                  {formatMoney(b.balance, currency)}
                </span>
              </span>
            </div>
            <div className="relative grid h-3 grid-cols-2" aria-hidden="true">
              <div className="flex justify-end rounded-l-full bg-fog">
                {b.balance < 0 && (
                  <div className="h-full rounded-l-full bg-owe" style={{ width: `${pct}%` }} />
                )}
              </div>
              <div className="flex rounded-r-full bg-fog">
                {b.balance > 0 && (
                  <div className="h-full rounded-r-full bg-owed" style={{ width: `${pct}%` }} />
                )}
              </div>
              <div className="absolute inset-y-[-3px] left-1/2 w-0.5 -translate-x-1/2 rounded bg-ink" />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
