"use client";

import { useActionState, useState } from "react";
import {
  createInviteAction,
  deleteExpenseAction,
  joinGroupAction,
  leaveGroupAction,
  settleUpAction,
} from "@/lib/actions/groups";
import type { ActionState } from "@/lib/actions/state";
import { FormError } from "./form-error";
import { SubmitButton } from "./submit-button";

export function SettleUpButton({
  groupId,
  fromId,
  toId,
  amount,
  label,
}: {
  groupId: string;
  fromId: string;
  toId: string;
  /** Decimal string, e.g. "45.00". */
  amount: string;
  label: string;
}) {
  const [state, action] = useActionState<ActionState, FormData>(
    settleUpAction.bind(null, groupId),
    {},
  );
  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="fromId" value={fromId} />
      <input type="hidden" name="toId" value={toId} />
      <input type="hidden" name="amount" value={amount} />
      <SubmitButton className="btn btn-quiet btn-sm" pendingLabel="Recording…" aria-label={label}>
        Record payment
      </SubmitButton>
      <FormError message={state.error} />
    </form>
  );
}

export function InviteLink({ groupId }: { groupId: string }) {
  const [state, action] = useActionState<ActionState, FormData>(
    () => createInviteAction(groupId),
    {},
  );
  const [copied, setCopied] = useState(false);
  const url =
    state.data && typeof window !== "undefined"
      ? `${window.location.origin}/join/${state.data}`
      : undefined;

  return (
    <div className="grid gap-3">
      {url ? (
        <>
          <label htmlFor="invite-url" className="field-label">
            Share this link. It works for 7 days.
          </label>
          <div className="flex gap-2">
            <input id="invite-url" className="input text-sm" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
            <button
              type="button"
              className="btn btn-quiet btn-sm self-center"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                } catch {
                  // Clipboard can be blocked; leave the link selected for manual copy.
                  (document.getElementById("invite-url") as HTMLInputElement | null)?.select();
                }
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="sr-only" aria-live="polite">
            {copied ? "Invite link copied to clipboard" : ""}
          </p>
        </>
      ) : (
        <form action={action}>
          <SubmitButton className="btn btn-quiet btn-sm" pendingLabel="Creating link…">
            Create invite link
          </SubmitButton>
        </form>
      )}
      <FormError message={state.error} />
    </div>
  );
}

export function LeaveGroupButton({ groupId }: { groupId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [state, action] = useActionState<ActionState, FormData>(
    () => leaveGroupAction(groupId),
    {},
  );
  return (
    <div className="grid gap-2">
      {confirming ? (
        <form action={action} className="flex flex-wrap items-center gap-2">
          <SubmitButton className="btn btn-danger btn-sm" pendingLabel="Leaving…">
            Yes, leave group
          </SubmitButton>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setConfirming(false)}>
            Stay
          </button>
        </form>
      ) : (
        <button type="button" className="btn btn-danger btn-sm w-fit" onClick={() => setConfirming(true)}>
          Leave group
        </button>
      )}
      <FormError message={state.error} />
    </div>
  );
}

export function DeleteExpenseButton({ expenseId }: { expenseId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [state, action] = useActionState<ActionState, FormData>(
    () => deleteExpenseAction(expenseId),
    {},
  );
  return (
    <div className="grid gap-2">
      {confirming ? (
        <form action={action} className="flex flex-wrap items-center gap-2">
          <SubmitButton className="btn btn-danger" pendingLabel="Deleting…">
            Yes, delete expense
          </SubmitButton>
          <button type="button" className="btn btn-quiet" onClick={() => setConfirming(false)}>
            Keep it
          </button>
        </form>
      ) : (
        <button type="button" className="btn btn-danger w-fit" onClick={() => setConfirming(true)}>
          Delete expense
        </button>
      )}
      <FormError message={state.error} />
    </div>
  );
}

export function JoinGroupButton({ token }: { token: string }) {
  const [state, action] = useActionState<ActionState, FormData>(() => joinGroupAction(token), {});
  return (
    <form action={action} className="grid gap-3">
      <SubmitButton pendingLabel="Joining…">Join group</SubmitButton>
      <FormError message={state.error} />
    </form>
  );
}
