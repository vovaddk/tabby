"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import {
  createExpense,
  deleteExpense,
  recordPayment,
  updateExpense,
} from "@/lib/server/expenses";
import { acceptInvite, createGroup, createInvite, leaveGroup } from "@/lib/server/groups";
import { requireUser } from "@/lib/server/session";
import { expenseSchema, groupSchema, paymentSchema } from "@/lib/validation";
import { toActionState, type ActionState } from "./state";

// Every action resolves the user from the session cookie and passes it to the
// service layer, which checks group membership before touching any data.

export async function createGroupAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  let groupId: string;
  try {
    groupId = await createGroup(db, user.id, groupSchema.parse(Object.fromEntries(form)));
  } catch (error) {
    return toActionState(error);
  }
  redirect(`/groups/${groupId}`);
}

export async function createInviteAction(groupId: string): Promise<ActionState> {
  const user = await requireUser();
  try {
    const { token } = await createInvite(db, groupId, user.id);
    revalidatePath(`/groups/${groupId}`);
    return { ok: true, data: token };
  } catch (error) {
    return toActionState(error);
  }
}

export async function joinGroupAction(token: string): Promise<ActionState> {
  const user = await requireUser();
  let groupId: string;
  try {
    groupId = await acceptInvite(db, token, user.id);
  } catch (error) {
    return toActionState(error);
  }
  redirect(`/groups/${groupId}`);
}

export async function leaveGroupAction(groupId: string): Promise<ActionState> {
  const user = await requireUser();
  try {
    await leaveGroup(db, groupId, user.id);
  } catch (error) {
    return toActionState(error);
  }
  redirect("/dashboard");
}

/** Reads the expense form: checked participants plus one value field per person. */
function readExpenseForm(form: FormData) {
  const participants = form.getAll("participant").map((id) => ({
    userId: String(id),
    value: String(form.get(`value_${String(id)}`) ?? ""),
  }));
  return expenseSchema.parse({
    description: form.get("description"),
    amount: form.get("amount"),
    payerId: form.get("payerId"),
    date: form.get("date"),
    category: form.get("category"),
    splitMode: form.get("splitMode"),
    participants,
  });
}

export async function saveExpenseAction(
  groupId: string,
  expenseId: string | null,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  try {
    const input = readExpenseForm(form);
    if (expenseId) await updateExpense(db, user.id, expenseId, input);
    else await createExpense(db, user.id, groupId, input);
  } catch (error) {
    return toActionState(error);
  }
  redirect(`/groups/${groupId}`);
}

export async function deleteExpenseAction(expenseId: string): Promise<ActionState> {
  const user = await requireUser();
  let groupId: string;
  try {
    groupId = await deleteExpense(db, user.id, expenseId);
  } catch (error) {
    return toActionState(error);
  }
  redirect(`/groups/${groupId}`);
}

export async function settleUpAction(
  groupId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  try {
    await recordPayment(db, user.id, groupId, paymentSchema.parse(Object.fromEntries(form)));
  } catch (error) {
    return toActionState(error);
  }
  revalidatePath(`/groups/${groupId}`);
  return { ok: true };
}
