import { CircleCheck, CircleDashed, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { describeBackgroundStatus } from "@/components/background-sync-status";
import { CopyField } from "@/components/copy-field";
import { BackLink, LoadingForm, PageHeader } from "@/components/ui";
import {
  deletionVerificationToken,
  EBAY_PATHS,
  ebaySettingsSummary,
  readEbaySettings,
} from "@/lib/ebay/config";
import { backgroundReport } from "@/lib/ebay/background-status";
import { BACKGROUND_EVERY_MINUTES } from "@/lib/ebay/background-url";
import { getContext } from "@/lib/session";
import { siteOrigin } from "@/lib/site-url";

export const metadata: Metadata = { title: "Connect eBay" };

export default function EbaySetupPage() {
  return (
    <>
      <BackLink href="/settings" label="Settings" />
      <PageHeader
        title="Connect eBay"
        subtitle="A one-time setup in eBay's developer site and Vercel. About 10 minutes."
      />
      <Suspense fallback={<LoadingForm />}>
        <Guide />
      </Suspense>
    </>
  );
}

type Status = "done" | "todo" | "problem";

function Step({
  n,
  title,
  status,
  id,
  children,
}: {
  n: number;
  title: string;
  status?: Status;
  id?: string;
  children: ReactNode;
}) {
  const icon =
    status === "done" ? (
      <CircleCheck size={18} className="text-accent" aria-label="Done" />
    ) : status === "problem" ? (
      <TriangleAlert size={18} className="text-negative" aria-label="Needs fixing" />
    ) : status === "todo" ? (
      <CircleDashed size={18} className="text-muted" aria-label="To do" />
    ) : null;
  return (
    <section id={id} className="card mb-4 scroll-mt-20 p-4 sm:p-5">
      <h2 className="mb-2 flex items-center gap-2 font-semibold">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[13px] text-accent-strong">
          {n}
        </span>
        <span className="flex-1">{title}</span>
        {icon}
      </h2>
      <div className="space-y-3 text-sm">{children}</div>
    </section>
  );
}

async function Guide() {
  const ctx = await getContext();
  const origin = await siteOrigin();
  const settings = readEbaySettings();
  const using = ebaySettingsSummary();
  const { data: conn } = await ctx.supabase
    .from("ebay_connections")
    .select("ebay_username")
    .maybeSingle();

  const keysStatus: Status = settings.config
    ? settings.problems.length
      ? "problem"
      : "done"
    : settings.problems.length
      ? "problem"
      : "todo";

  return (
    <>
      <p className="mb-4 text-sm text-muted">
        eBay only lets websites read your orders through its developer program, which you&rsquo;ve
        joined. Open{" "}
        <a href="https://developer.ebay.com/my/keys" className="underline" target="_blank" rel="noreferrer">
          developer.ebay.com
        </a>{" "}
        in another tab and work through these steps. Wording on eBay&rsquo;s pages changes now and
        then; look for the closest match.
      </p>

      <Step n={1} title="Create your Production keys">
        <p>
          In the developer site, open <strong>Application Keys</strong> (under your name at the
          top). In the <strong>Production</strong> column, give the application a title, such as{" "}
          <em>Resale Ledger</em>, and create a keyset.
        </p>
        <p>
          You&rsquo;ll get an <strong>App ID (Client ID)</strong> and a{" "}
          <strong>Cert ID (Client Secret)</strong>. If eBay says the keyset is disabled until you
          set up account deletion notifications, that&rsquo;s step 2.
        </p>
      </Step>

      <Step n={2} title="Account deletion notifications">
        <p>
          eBay asks every app to accept a notice when an eBay member closes their account. Next to
          your Production keyset, open <strong>Notifications</strong> (it may be called{" "}
          <strong>Alerts &amp; Notifications</strong>) and pick{" "}
          <strong>Marketplace Account Deletion</strong>. Enter your email for alerts, then copy
          these two in:
        </p>
        <CopyField label="Notification endpoint URL" value={`${origin}${EBAY_PATHS.deletion}`} />
        <CopyField label="Verification token" value={deletionVerificationToken()} />
        <p>
          Tap <strong>Save</strong>. eBay checks the address straight away; then{" "}
          <strong>Send Test Notification</strong> should succeed. This site keeps nothing about
          other eBay members, so there&rsquo;s never anything to delete.
        </p>
      </Step>

      <Step n={3} title="Sign-in settings (your RuName)">
        <p>
          Next to your Production keyset, open <strong>User Tokens</strong>. Under{" "}
          <em>Get a Token from eBay via Your Application</em>, tap{" "}
          <strong>Add eBay Redirect URL</strong> and fill it in:
        </p>
        <CopyField label="Your privacy policy URL" value={`${origin}${EBAY_PATHS.privacy}`} />
        <CopyField label="Your auth accepted URL" value={`${origin}${EBAY_PATHS.accepted}`} />
        <CopyField label="Your auth declined URL" value={`${origin}${EBAY_PATHS.declined}`} />
        <p>
          Choose <strong>OAuth</strong> if asked, and save. eBay then shows the setting&rsquo;s{" "}
          <strong>RuName</strong> (eBay Redirect URL name). It looks like{" "}
          <code className="text-[13px]">Your_Name-YourName-Resale-abcdefg</code>. Copy it for the
          next step.
        </p>
      </Step>

      <Step n={4} title="Add the keys to Vercel" status={keysStatus}>
        <p>
          In Vercel, open your project, then <strong>Settings → Environment Variables</strong>, and
          add these three:
        </p>
        <ul className="space-y-1.5">
          <li>
            <code className="text-[13px] font-semibold">EBAY_CLIENT_ID</code>: the App ID (Client ID)
          </li>
          <li>
            <code className="text-[13px] font-semibold">EBAY_CLIENT_SECRET</code>: the Cert ID
            (Client Secret)
          </li>
          <li>
            <code className="text-[13px] font-semibold">EBAY_RU_NAME</code>: the RuName from step 3
          </li>
        </ul>
        <p>
          Then <strong>Deployments</strong>, tap <strong>⋯</strong> next to the newest one, and{" "}
          <strong>Redeploy</strong>. Vercel only picks up new settings after a redeploy.
        </p>
        <p className="text-muted">
          Keep the Cert ID private: paste it only into Vercel, never into a chat or email. Don&rsquo;t
          start these names with NEXT_PUBLIC_.
        </p>
        {settings.config && !settings.problems.length ? (
          <p className="font-medium text-accent">All three are in place.</p>
        ) : settings.missing.length < 3 ? (
          <p>Still missing: {settings.missing.join(", ")}.</p>
        ) : null}
        {settings.problems.map((problem) => (
          <p key={problem} className="text-negative">
            {problem}
          </p>
        ))}
        {settings.missing.length < 3 ? (
          <div id="using" className="scroll-mt-20 rounded-xl border border-line bg-surface-2 p-3">
            <p className="mb-2 font-medium">What the site is using now</p>
            <dl className="space-y-2 text-[13px]">
              {(
                [
                  ["EBAY_CLIENT_ID (App ID)", using.appId],
                  ["EBAY_CLIENT_SECRET (Cert ID, partly hidden)", using.certId],
                  ["EBAY_RU_NAME (RuName)", using.ruName],
                  ["Keys for", using.environment === "sandbox" ? "eBay Sandbox" : "eBay Production"],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted">{label}</dt>
                  <dd className="break-all font-mono">{value || "(not set)"}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[13px] text-muted">
              If eBay says &ldquo;Input request parameters are invalid&rdquo; when you connect, these
              don&rsquo;t match what eBay has. The App ID must be the one in the{" "}
              <strong>Production</strong> column of Application Keys, and the RuName must be the one
              on the <strong>User Tokens</strong> page of that same Production keyset (Sandbox has
              its own, which won&rsquo;t work here). Fix them in Vercel and redeploy.
            </p>
          </div>
        ) : null}
      </Step>

      <Step n={5} title="Connect" status={conn ? "done" : settings.config ? "todo" : undefined}>
        {conn ? (
          <p>
            Connected{conn.ebay_username ? ` as ${conn.ebay_username}` : ""}. Your sales are in{" "}
            <Link href="/sales" className="underline">
              Sales
            </Link>
            .
          </p>
        ) : settings.config ? (
          <>
            <p>
              Sign in to eBay and agree to let this site read your orders, your listings and postage
              label payments.
            </p>
            <a href="/marketplace/connect" className="btn btn-primary">
              Connect eBay
            </a>
          </>
        ) : (
          <p>Once step 4 is done and the site has redeployed, a Connect eBay button appears here.</p>
        )}
      </Step>

      <BackgroundStep origin={origin} />
    </>
  );
}

async function BackgroundStep({ origin }: { origin: string }) {
  const { status, now } = await backgroundReport(origin);
  const { tone, text } = describeBackgroundStatus(status, now);
  const stepStatus: Status =
    status.state === "on" || status.state === "waiting" ? "done" : status.state === "no-key" ? "todo" : "problem";
  return (
    <Step n={6} title="Background sync (optional)" status={stepStatus} id="background">
      <p>
        Without this, new sales come in when you open the site. With it, your Supabase database asks
        the site to check eBay every {BACKGROUND_EVERY_MINUTES} minutes, even when it&rsquo;s closed.
      </p>
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          In Supabase, open <strong>Project Settings → API Keys</strong>. Under{" "}
          <strong>Secret keys</strong>, copy the secret key (it starts{" "}
          <code className="text-[13px]">sb_secret_</code>). If there isn&rsquo;t one, add a new
          secret key first.
        </li>
        <li>
          In Vercel, add it as <code className="text-[13px] font-semibold">SUPABASE_SECRET_KEY</code>{" "}
          under Settings → Environment Variables, then redeploy.
        </li>
        <li>
          Run the setup script in Supabase&rsquo;s SQL Editor again (
          <Link href="/setup-check/script" className="underline">
            get the setup script
          </Link>
          ). It turns on Supabase&rsquo;s Cron and sets the check to run every{" "}
          {BACKGROUND_EVERY_MINUTES} minutes. It&rsquo;s safe to run again and keeps your data.
        </li>
        <li>Open this page or Settings once, so the site can tell the database its address.</li>
      </ol>
      <p className="text-muted">
        Keep the secret key private, like the Cert ID: it can read and change everything in your
        database. Paste it only into Vercel, and don&rsquo;t start the name with NEXT_PUBLIC_.
      </p>
      <p
        className={
          tone === "good" ? "font-medium text-accent" : tone === "bad" ? "text-negative" : "text-muted"
        }
      >
        {text}
      </p>
    </Step>
  );
}
