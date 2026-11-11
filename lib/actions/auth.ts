"use server";

import { redirect } from "next/navigation";
import { db } from "@/db";
import { signIn, signUp } from "@/lib/server/auth";
import { endSession, startSession } from "@/lib/server/session";
import { signInSchema, signUpSchema } from "@/lib/validation";
import { safeNext, toActionState, type ActionState } from "./state";

const echo = (form: FormData) => ({
  name: String(form.get("name") ?? ""),
  email: String(form.get("email") ?? ""),
});

export async function signUpAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  try {
    const input = signUpSchema.parse(Object.fromEntries(form));
    const userId = await signUp(db, input);
    await startSession(userId);
  } catch (error) {
    return { ...toActionState(error), values: echo(form) };
  }
  redirect(safeNext(form.get("next")));
}

export async function signInAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  try {
    const input = signInSchema.parse(Object.fromEntries(form));
    const user = await signIn(db, input);
    await startSession(user.id);
  } catch (error) {
    return { ...toActionState(error), values: echo(form) };
  }
  redirect(safeNext(form.get("next")));
}

export async function signOutAction() {
  await endSession();
  redirect("/");
}
