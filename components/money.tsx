import { formatMoney } from "@/lib/money";

/** Formatted amount. `tone` colours it by sign: owed (positive) or owe (negative). */
export function Money({
  amount,
  currency,
  tone = false,
  className = "",
}: {
  amount: number;
  currency: string;
  tone?: boolean;
  className?: string;
}) {
  const color = !tone || amount === 0 ? "" : amount > 0 ? "text-owed" : "text-owe";
  return <span className={`amount ${color} ${className}`}>{formatMoney(amount, currency)}</span>;
}
