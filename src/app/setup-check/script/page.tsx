import type { Metadata } from "next";
import Link from "next/link";
import { SETUP_SCRIPT } from "@/generated/setup-script";
import { CopyScript } from "./copy-script";

export const metadata: Metadata = { title: "Database setup script" };

export default function SetupScriptPage() {
  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Database setup script</h1>
      <p className="mt-1 text-sm text-muted">
        This creates the tables, security rules, reports and receipt storage the site needs. It&rsquo;s
        safe to run more than once: it adds whatever is missing and keeps your data.
      </p>
      <ol className="my-5 list-decimal space-y-1.5 pl-5 text-sm">
        <li>Tap <strong>Copy the setup script</strong> below.</li>
        <li>
          In your Supabase project, open <strong>SQL Editor</strong> and start a{" "}
          <strong>New query</strong>.
        </li>
        <li>Paste the script in, then tap <strong>Run</strong>.</li>
        <li>
          You should see &ldquo;Success. No rows returned&rdquo;. If Supabase warns that the script
          changes things, that&rsquo;s expected: confirm to run it.
        </li>
        <li>Come back and open your site again.</li>
      </ol>
      <CopyScript sql={SETUP_SCRIPT} />
      <div className="mt-6 flex flex-wrap gap-2">
        <Link href="/setup-check" className="btn btn-secondary">
          Run the setup check
        </Link>
        <Link href="/" className="btn btn-secondary">
          Back to the site
        </Link>
      </div>
    </main>
  );
}
