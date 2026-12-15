import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center px-4 text-center">
      <p className="text-lg font-semibold">Not found</p>
      <p className="mt-1 text-sm text-muted">That page or record doesn&rsquo;t exist, or it was deleted.</p>
      <Link href="/" className="btn btn-primary mt-5">
        Back to overview
      </Link>
    </main>
  );
}
