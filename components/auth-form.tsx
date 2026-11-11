"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signInAction, signUpAction } from "@/lib/actions/auth";
import type { ActionState } from "@/lib/actions/state";
import { FormError } from "./form-error";
import { SubmitButton } from "./submit-button";

function Field({
  name,
  label,
  error,
  hint,
  ...input
}: React.InputHTMLAttributes<HTMLInputElement> & {
  name: string;
  label: string;
  error?: string;
  hint?: string;
}) {
  const describedBy = [error && `${name}-error`, hint && `${name}-hint`].filter(Boolean).join(" ");
  return (
    <div className="field">
      <label htmlFor={name} className="field-label">
        {label}
      </label>
      <input
        id={name}
        name={name}
        className="input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...input}
      />
      {hint && !error && (
        <p id={`${name}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${name}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function AuthForm({ mode, next }: { mode: "sign-in" | "sign-up"; next?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(
    mode === "sign-in" ? signInAction : signUpAction,
    {},
  );
  const f = state.fields ?? {};
  const isSignUp = mode === "sign-up";
  const query = next ? `?next=${encodeURIComponent(next)}` : "";

  return (
    <form action={action} className="grid gap-5" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <FormError message={state.error && !Object.keys(f).length ? state.error : undefined} />
      {isSignUp && (
        <Field
          name="name"
          label="Your name"
          autoComplete="name"
          required
          maxLength={60}
          defaultValue={state.values?.name}
          error={f.name}
        />
      )}
      <Field
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.values?.email}
        error={f.email}
      />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete={isSignUp ? "new-password" : "current-password"}
        required
        minLength={isSignUp ? 10 : undefined}
        hint={isSignUp ? "At least 10 characters." : undefined}
        error={f.password}
      />
      <SubmitButton pendingLabel={isSignUp ? "Creating account…" : "Signing in…"}>
        {isSignUp ? "Create account" : "Sign in"}
      </SubmitButton>
      <p className="text-sm text-muted">
        {isSignUp ? "Already have an account? " : "New to tabby? "}
        <Link
          href={`${isSignUp ? "/sign-in" : "/sign-up"}${query}`}
          className="font-semibold text-cobalt underline underline-offset-4"
        >
          {isSignUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
