"use client";

import { useActionState } from "react";
import { createGroupAction } from "@/lib/actions/groups";
import type { ActionState } from "@/lib/actions/state";
import { FormError } from "./form-error";
import { SubmitButton } from "./submit-button";

const COMMON = ["EUR", "USD", "GBP", "UAH", "PLN", "CHF", "JPY", "CAD", "AUD"];

export function NewGroupForm() {
  const [state, action] = useActionState<ActionState, FormData>(createGroupAction, {});
  const f = state.fields ?? {};
  return (
    <form action={action} className="grid gap-5">
      <FormError message={!Object.keys(f).length ? state.error : undefined} />
      <div className="field">
        <label htmlFor="name" className="field-label">
          Group name
        </label>
        <input
          id="name"
          name="name"
          className="input"
          required
          maxLength={60}
          placeholder="Lisbon long weekend"
          aria-invalid={f.name ? true : undefined}
          aria-describedby={f.name ? "name-error" : undefined}
        />
        {f.name && (
          <p id="name-error" className="field-error">
            {f.name}
          </p>
        )}
      </div>
      <div className="field">
        <label htmlFor="currency" className="field-label">
          Currency
        </label>
        <input
          id="currency"
          name="currency"
          className="input uppercase"
          required
          defaultValue="EUR"
          list="currency-options"
          maxLength={3}
          autoComplete="off"
          aria-invalid={f.currency ? true : undefined}
          aria-describedby={f.currency ? "currency-error" : "currency-hint"}
        />
        <datalist id="currency-options">
          {COMMON.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {f.currency ? (
          <p id="currency-error" className="field-error">
            {f.currency}
          </p>
        ) : (
          <p id="currency-hint" className="text-sm text-muted">
            Three-letter ISO code. Every expense in the group uses it.
          </p>
        )}
      </div>
      <SubmitButton pendingLabel="Creating…">Create group</SubmitButton>
    </form>
  );
}
