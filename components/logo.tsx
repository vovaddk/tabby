import Link from "next/link";

/** Wordmark: a receipt tab with a notch, next to the lowercase name. */
export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 rounded-lg" aria-label="tabby home">
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
        <path
          d="M5 3h18v19l-3-2-3 2-3-2-3 2-3-2-3 2z"
          fill="var(--color-tab)"
          stroke="var(--color-ink)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M9 9h10M9 13h6" stroke="var(--color-ink)" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <span className="font-display text-2xl font-extrabold tracking-tight">tabby</span>
    </Link>
  );
}
