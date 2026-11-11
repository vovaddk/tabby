import type { Metadata } from "next";
import Link from "next/link";
import { JoinGroupButton } from "@/components/group-controls";
import { Logo } from "@/components/logo";
import { db } from "@/db";
import { AppError } from "@/lib/server/errors";
import { previewInvite } from "@/lib/server/groups";
import { getCurrentUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Join group", robots: { index: false } };

async function loadInvite(token: string) {
  try {
    return { invite: await previewInvite(db, token), problem: null };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { invite: null, problem: error.message };
  }
}

export default async function JoinPage({ params }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const user = await getCurrentUser();
  const { invite, problem } = await loadInvite(token);
  const next = encodeURIComponent(`/join/${token}`);

  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto w-full max-w-6xl px-5 py-5">
        <Logo />
      </header>
      <main id="main" className="flex flex-1 items-start justify-center px-5 pb-16 pt-6 sm:pt-12">
        <div className="panel grid w-full max-w-md gap-4">
          {invite ? (
            <>
              <p className="text-muted">You&rsquo;re invited to</p>
              <h1 className="text-4xl font-extrabold">{invite.groupName}</h1>
              <p className="text-muted">
                {invite.memberCount} {invite.memberCount === 1 ? "person is" : "people are"} already
                splitting costs here.
              </p>
              {user ? (
                <JoinGroupButton token={token} />
              ) : (
                <div className="grid gap-3">
                  <Link href={`/sign-up?next=${next}`} className="btn btn-primary">
                    Create an account to join
                  </Link>
                  <Link href={`/sign-in?next=${next}`} className="btn btn-quiet">
                    I already have an account
                  </Link>
                </div>
              )}
            </>
          ) : (
            <>
              <h1 className="text-3xl font-bold">This invite link doesn&rsquo;t work</h1>
              <p className="text-muted">{problem}</p>
              <Link href="/" className="btn btn-quiet w-fit">
                Go to tabby
              </Link>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
