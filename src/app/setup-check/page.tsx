import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { describeKey, describeUrl, runConnectionChecks, type Check } from "@/lib/setup-check";
import { runSignedInChecks } from "@/lib/setup-check-user";
import { createClient } from "@/lib/supabase/server";
import {
  KEY_VARIABLE,
  RAW_SUPABASE_KEY,
  RAW_SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
  supabaseConfigured,
} from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Setup check" };

export default function SetupCheckPage() {
  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Setup check</h1>
      <p className="mt-1 mb-5 text-sm text-muted">
        Checks the Supabase settings this site was deployed with, and whether it can talk to your
        Supabase project.
      </p>
      <Suspense
        fallback={
          <p className="card p-4 text-sm text-muted" aria-busy="true">
            Checking…
          </p>
        }
      >
        <Results />
      </Suspense>
      <p className="mt-6 text-[13px] text-muted">
        Nothing secret is shown here: the project URL and publishable key are already part of the
        site&rsquo;s public code.
      </p>
      <Link href="/login" className="btn btn-secondary mt-4">
        Back to sign in
      </Link>
    </main>
  );
}

const ICONS = {
  ok: <CheckCircle2 size={20} className="shrink-0 text-positive" aria-label="OK" />,
  warn: <AlertTriangle size={20} className="shrink-0 text-warning-fg" aria-label="Worth a look" />,
  fail: <XCircle size={20} className="shrink-0 text-negative" aria-label="Needs fixing" />,
};

async function Results() {
  await connection();
  const checks: Check[] = [describeUrl(RAW_SUPABASE_URL), describeKey(RAW_SUPABASE_KEY, KEY_VARIABLE)];
  let signedInAs: string | null = null;
  if (supabaseConfigured) {
    // If you're signed in, check the database as you, the way the app does.
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims().catch(() => ({ data: null }));
    const userId = data?.claims?.sub ?? null;
    signedInAs = (data?.claims?.email as string | undefined) ?? (userId ? "you" : null);
    const connection = await runConnectionChecks(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, fetch, {
      database: !userId,
    });
    checks.push(...connection);
    const connected = connection.some((c) => c.title === "Connection to Supabase" && c.status === "ok");
    if (userId && connected) checks.push(...(await runSignedInChecks(supabase, userId)));
  }
  const databaseProblem = checks.some(
    (c) =>
      ["Database tables", "Your data tables", "Reports", "Receipt storage"].includes(c.title) &&
      c.status === "fail",
  );
  const failed = checks.some((c) => c.status === "fail");
  const settingProblem = checks.slice(0, 2).some((c) => c.status === "fail") ||
    checks.some((c) => c.title === "Connection to Supabase" && c.status === "fail");

  return (
    <>
      <div
        role="status"
        className={`mb-4 rounded-xl px-4 py-3 text-sm ${
          failed ? "bg-warning-soft text-warning-fg" : "bg-accent-soft text-accent-strong"
        }`}
      >
        {failed
          ? "Something needs fixing. Follow the red items below."
          : "Everything the site needs is working."}
      </div>

      {signedInAs ? (
        <p className="mb-3 text-[13px] text-muted">Checking the database as {signedInAs}.</p>
      ) : null}

      <ul className="card divide-y divide-line">
        {checks.map((c) => (
          <li key={c.title} className="flex gap-3 p-4">
            {ICONS[c.status]}
            <div className="min-w-0">
              <p className="font-medium">{c.title}</p>
              <p className="mt-0.5 text-sm break-words text-muted">{c.detail}</p>
            </div>
          </li>
        ))}
      </ul>

      {databaseProblem ? (
        <Link href="/setup-check/script" className="btn btn-primary mt-4 w-full sm:w-auto">
          Get the setup script
        </Link>
      ) : null}

      {settingProblem ? (
        <div className="card mt-4 p-4 text-sm">
          <p className="font-medium">After changing a setting in Vercel</p>
          <p className="mt-1 text-muted">
            Vercel only uses new settings after a fresh deploy. In your Vercel project, open{" "}
            <strong className="text-fg">Deployments</strong>, tap the <strong className="text-fg">⋯</strong>{" "}
            menu on the newest one, and choose <strong className="text-fg">Redeploy</strong>. Then
            reload this page.
          </p>
        </div>
      ) : null}
    </>
  );
}
