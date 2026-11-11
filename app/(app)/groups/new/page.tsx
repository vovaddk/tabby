import type { Metadata } from "next";
import Link from "next/link";
import { NewGroupForm } from "@/components/new-group-form";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "New group" };

export default async function NewGroupPage() {
  await requireUser();
  return (
    <div className="mx-auto grid max-w-lg gap-6">
      <Link href="/dashboard" className="w-fit text-sm font-semibold text-muted hover:text-ink">
        Back to your groups
      </Link>
      <div className="panel">
        <h1 className="mb-1 text-3xl font-bold">New group</h1>
        <p className="mb-6 text-muted">You can invite people once the group exists.</p>
        <NewGroupForm />
      </div>
    </div>
  );
}
