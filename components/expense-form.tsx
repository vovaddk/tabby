"use client";

import { startTransition, useActionState, useState } from "react";
import { saveExpenseAction } from "@/lib/actions/groups";
import type { ActionState } from "@/lib/actions/state";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  SPLIT_MODE_LABELS,
  SPLIT_MODES,
  type Category,
  type SplitMode,
} from "@/lib/constants";
import { formatMoney, parseAmount, parseSplitValue, splitExpense } from "@/lib/money";
import { FormError } from "./form-error";

export interface ExpenseFormInitial {
  description: string;
  amount: string;
  payerId: string;
  date: string;
  category: Category;
  splitMode: SplitMode;
  /** userId to raw value, for everyone included in the split. */
  values: Record<string, string>;
}

const HINTS: Record<SplitMode, string> = {
  equal: "Everyone ticked pays the same. Leftover cents go to the first people in the list.",
  exact: "Type what each person owes. It must add up to the total.",
  percent: "Percentages must add up to exactly 100%.",
  shares: "Whole numbers. Someone with 2 shares pays twice as much as someone with 1.",
};

/** Live preview with the same pure split logic the server uses. */
function preview(
  mode: SplitMode,
  amountRaw: string,
  ids: string[],
  values: Record<string, string>,
  currency: string,
) {
  const total = parseAmount(amountRaw || "", currency);
  // Same order as the server so remainder cents land on the same people.
  const sorted = [...ids].sort();
  const weights = sorted.map((id) => ({ userId: id, weight: parseSplitValue(mode, values[id] ?? "", currency) }));
  let status: string | null = null;
  if (mode === "exact" && total !== null) {
    const assigned = weights.reduce((a, w) => a + (w.weight ?? 0), 0);
    const diff = total - assigned;
    status = diff === 0 ? "Adds up" : diff > 0 ? `${formatMoney(diff, currency)} left to assign` : `${formatMoney(-diff, currency)} too much`;
  }
  if (mode === "percent") {
    const bp = weights.reduce((a, w) => a + (w.weight ?? 0), 0);
    const left = 10000 - bp;
    status = left === 0 ? "Adds up to 100%" : left > 0 ? `${(left / 100).toFixed(2)}% left` : `${(-left / 100).toFixed(2)}% over`;
  }
  if (!total || ids.length === 0 || weights.some((w) => w.weight === null)) {
    return { shares: new Map<string, number>(), status, valid: false };
  }
  try {
    const shares = splitExpense(
      total,
      mode,
      weights.map((w) => ({ userId: w.userId, weight: w.weight as number })),
    );
    return { shares: new Map(shares.map((s) => [s.userId, s.amount])), status, valid: true };
  } catch {
    return { shares: new Map<string, number>(), status, valid: false };
  }
}

export function ExpenseForm({
  groupId,
  expenseId,
  currency,
  members,
  initial,
}: {
  groupId: string;
  expenseId?: string;
  currency: string;
  members: { id: string; name: string }[];
  initial: ExpenseFormInitial;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    saveExpenseAction.bind(null, groupId, expenseId ?? null),
    {},
  );
  const [mode, setMode] = useState<SplitMode>(initial.splitMode);
  const [amount, setAmount] = useState(initial.amount);
  const [included, setIncluded] = useState<Set<string>>(new Set(Object.keys(initial.values)));
  const [values, setValues] = useState<Record<SplitMode, Record<string, string>>>(() => ({
    equal: {},
    exact: initial.splitMode === "exact" ? initial.values : {},
    percent: initial.splitMode === "percent" ? initial.values : {},
    shares:
      initial.splitMode === "shares"
        ? initial.values
        : Object.fromEntries(members.map((m) => [m.id, "1"])),
  }));

  const f = state.fields ?? {};
  const ids = members.filter((m) => included.has(m.id)).map((m) => m.id);
  const { shares, status, valid } = preview(mode, amount, ids, values[mode], currency);
  const unit = mode === "percent" ? "%" : mode === "shares" ? "shares" : currency;
  const err = (key: string) =>
    f[key] ? (
      <p id={`${key}-error`} className="field-error">
        {f[key]}
      </p>
    ) : null;
  const invalid = (key: string) =>
    f[key] ? { "aria-invalid": true as const, "aria-describedby": `${key}-error` } : {};

  return (
    <form
      className="grid gap-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        // Submitting manually keeps the inputs as typed if the server rejects them.
        startTransition(() => formAction(data));
      }}
    >
      <FormError
        message={
          ["description", "amount", "payerId", "date", "split", "participants"].some((k) => f[k])
            ? undefined
            : state.error
        }
      />

      <div className="grid gap-5 sm:grid-cols-[1fr_12rem]">
        <div className="field">
          <label htmlFor="description" className="field-label">
            Description
          </label>
          <input
            id="description"
            name="description"
            className="input"
            required
            maxLength={120}
            defaultValue={initial.description}
            placeholder="Dinner at Taberna da Rua"
            {...invalid("description")}
          />
          {err("description")}
        </div>
        <div className="field">
          <label htmlFor="amount" className="field-label">
            Amount ({currency})
          </label>
          <input
            id="amount"
            name="amount"
            className="input amount text-right font-semibold"
            required
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            {...invalid("amount")}
          />
          {err("amount")}
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-3">
        <div className="field">
          <label htmlFor="payerId" className="field-label">
            Paid by
          </label>
          <select id="payerId" name="payerId" className="input" defaultValue={initial.payerId} {...invalid("payerId")}>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          {err("payerId")}
        </div>
        <div className="field">
          <label htmlFor="date" className="field-label">
            Date
          </label>
          <input id="date" name="date" type="date" className="input" required defaultValue={initial.date} {...invalid("date")} />
          {err("date")}
        </div>
        <div className="field">
          <label htmlFor="category" className="field-label">
            Category
          </label>
          <select id="category" name="category" className="input" defaultValue={initial.category}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <fieldset className="grid gap-3">
        <legend className="field-label mb-2">Split</legend>
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-fog p-1 sm:grid-cols-4">
          {SPLIT_MODES.map((m) => (
            <label
              key={m}
              className="cursor-pointer rounded-xl px-3 py-2 text-center text-sm font-semibold text-muted has-checked:bg-tab has-checked:text-ink has-focus-visible:outline-3 has-focus-visible:outline-cobalt"
            >
              <input
                type="radio"
                name="splitMode"
                value={m}
                checked={mode === m}
                onChange={() => setMode(m)}
                className="sr-only"
              />
              {SPLIT_MODE_LABELS[m]}
            </label>
          ))}
        </div>
        <p className="text-sm text-muted" id="split-hint">
          {HINTS[mode]}
        </p>
      </fieldset>

      <fieldset className="grid gap-2" aria-describedby="split-hint">
        <legend className="field-label mb-2">Split between</legend>
        <ul className="divide-y divide-line rounded-2xl border-[1.5px] border-line">
          {members.map((m) => {
            const on = included.has(m.id);
            const share = shares.get(m.id);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    name="participant"
                    value={m.id}
                    checked={on}
                    onChange={(e) => {
                      const next = new Set(included);
                      if (e.target.checked) next.add(m.id);
                      else next.delete(m.id);
                      setIncluded(next);
                    }}
                    className="size-5 accent-[var(--color-cobalt)]"
                  />
                  <span className="truncate font-medium">{m.name}</span>
                </label>
                {mode !== "equal" && on && (
                  <span className="flex items-center gap-2">
                    <input
                      name={`value_${m.id}`}
                      aria-label={`${m.name}, ${unit}`}
                      className="input amount w-28 text-right"
                      inputMode={mode === "shares" ? "numeric" : "decimal"}
                      autoComplete="off"
                      value={values[mode][m.id] ?? ""}
                      onChange={(e) =>
                        setValues({ ...values, [mode]: { ...values[mode], [m.id]: e.target.value } })
                      }
                      aria-invalid={f[`split.${m.id}`] ? true : undefined}
                    />
                    <span className="w-12 text-sm text-muted">{unit === currency ? "" : unit}</span>
                  </span>
                )}
                <output
                  className="amount w-24 text-right text-sm font-semibold"
                  aria-label={`${m.name} owes`}
                >
                  {on && share !== undefined ? formatMoney(share, currency) : on ? "" : "Not included"}
                </output>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap justify-between gap-2 text-sm" aria-live="polite">
          <span className={valid ? "text-owed font-semibold" : "text-muted"}>{status ?? (valid ? "Ready to save" : "")}</span>
          {(f.split || f.participants) && <span className="field-error">{f.split ?? f.participants}</span>}
        </div>
      </fieldset>

      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Saving…" : expenseId ? "Save changes" : "Add expense"}
        </button>
        <a href={`/groups/${groupId}`} className="btn btn-quiet">
          Cancel
        </a>
      </div>
    </form>
  );
}
