import { DatabaseZap } from "lucide-react";
import Link from "next/link";
import { explainDataError, type DataError } from "@/lib/data-errors";

/** Shown in place of a page when its data couldn't be loaded. */
export function DataErrorNotice({ error }: { error: DataError }) {
  const { title, body, showSetupScript } = explainDataError(error);
  return (
    <div role="alert" className="card p-5">
      <DatabaseZap size={24} className="text-warning-fg" aria-hidden />
      <h1 className="mt-2 text-lg font-semibold">{title}</h1>
      <p className="mt-1 text-sm text-muted">{body}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {showSetupScript ? (
          <Link href="/setup-check/script" className="btn btn-primary">
            Get the setup script
          </Link>
        ) : null}
        <Link href="/setup-check" className="btn btn-secondary">
          Run the setup check
        </Link>
      </div>
      <p className="mt-4 text-xs break-words text-muted">
        Details: {error.message}
        {error.code ? ` (${error.code})` : ""}
      </p>
    </div>
  );
}
