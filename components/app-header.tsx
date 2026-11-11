import Link from "next/link";
import { signOutAction } from "@/lib/actions/auth";
import type { SessionUser } from "@/lib/server/auth";
import { Logo } from "./logo";

export function AppHeader({ user }: { user: SessionUser }) {
  return (
    <header className="border-b border-line bg-fog/90 backdrop-blur supports-[backdrop-filter]:bg-fog/75 sticky top-0 z-20">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5">
        <div className="flex items-center gap-6">
          <Logo href="/dashboard" />
          <nav aria-label="Main">
            <Link href="/dashboard" className="hidden rounded-lg px-1 font-semibold text-muted hover:text-ink sm:inline">
              Your groups
            </Link>
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-muted md:inline" title={user.email}>
            {user.name}
          </span>
          <form action={signOutAction}>
            <button type="submit" className="btn btn-quiet btn-sm">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
