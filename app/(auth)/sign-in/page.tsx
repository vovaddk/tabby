import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { safeNext } from "@/lib/actions/state";
import { getCurrentUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" ? next : undefined;
  if (await getCurrentUser()) redirect(safeNext(nextPath ?? null));
  return (
    <>
      <h1 className="mb-1 text-3xl font-bold">Welcome back</h1>
      <p className="mb-6 text-muted">Sign in to see who owes what.</p>
      <AuthForm mode="sign-in" next={nextPath} />
    </>
  );
}
