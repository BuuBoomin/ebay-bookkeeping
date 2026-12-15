"use client";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      <p className="font-medium">Something went wrong loading this page.</p>
      <p className="mt-1 text-sm text-muted">Check your connection, then try again.</p>
      <button type="button" onClick={reset} className="btn btn-primary mt-4">
        Try again
      </button>
    </div>
  );
}
