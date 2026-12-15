"use client";

import Link from "next/link";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      <p className="font-medium">Something went wrong loading this page.</p>
      <p className="mt-1 text-sm text-muted">
        Try again. If it keeps happening, the setup check can usually say why.
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={reset} className="btn btn-primary">
          Try again
        </button>
        <Link href="/setup-check" className="btn btn-secondary">
          Run the setup check
        </Link>
      </div>
      {error.digest ? <p className="mt-4 text-xs text-muted">Error reference: {error.digest}</p> : null}
    </div>
  );
}
