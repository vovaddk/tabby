import Link from "next/link";
import { Logo } from "@/components/logo";

export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto w-full max-w-6xl px-5 py-5">
        <Logo />
      </header>
      <main id="main" className="mx-auto grid w-full max-w-md gap-4 px-5 pt-12">
        <h1 className="text-4xl font-extrabold">Nothing here</h1>
        <p className="text-muted">
          This page doesn&rsquo;t exist, or it belongs to a group you&rsquo;re not in.
        </p>
        <Link href="/dashboard" className="btn btn-primary w-fit">
          Go to your groups
        </Link>
      </main>
    </div>
  );
}
