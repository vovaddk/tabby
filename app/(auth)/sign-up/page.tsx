import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { getCurrentUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  const { next } = await searchParams;
  if (await getCurrentUser()) redirect("/dashboard");
  return (
    <>
      <h1 className="mb-1 text-3xl font-bold">Start a tab</h1>
      <p className="mb-6 text-muted">One account for every trip, flat and dinner.</p>
      <AuthForm mode="sign-up" next={typeof next === "string" ? next : undefined} />
    </>
  );
}
