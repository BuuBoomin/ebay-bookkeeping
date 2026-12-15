import { Download, LogOut, Smartphone, Store } from "lucide-react";
import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { DataErrorNotice } from "@/components/data-error-notice";
import { describeBackgroundStatus } from "@/components/background-sync-status";
import { EbaySync } from "@/components/ebay-sync";
import { LoadingForm, PageHeader } from "@/components/ui";
import { disconnectEbay } from "@/lib/ebay/actions";
import { backgroundReport } from "@/lib/ebay/background-status";
import { hasListingsAccess, hasPostageAccess, readEbaySettings } from "@/lib/ebay/config";
import { CONNECT_RESULTS, isConnectResult } from "@/lib/ebay/connect-results";
import { allPeriods } from "@/lib/periods";
import { getContext, type PageContext } from "@/lib/session";
import { siteOrigin } from "@/lib/site-url";
import { signOut } from "./actions";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage({ searchParams }: PageProps<"/settings">) {
  return (
    <>
      <PageHeader title="Settings" />
      <Suspense fallback={<LoadingForm />}>
        <Settings searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function Section({
  title,
  icon,
  id,
  children,
}: {
  title: string;
  icon?: ReactNode;
  id?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="card mb-4 scroll-mt-20 p-4 sm:p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

async function Settings({ searchParams }: Pick<PageProps<"/settings">, "searchParams">) {
  const ctx = await getContext();
  const { ebay: ebayResult } = await searchParams;
  const periods = allPeriods(ctx.today, ctx.taxYearStartMonth);

  return (
    <>
      <Section title="Preferences">
        {ctx.settingsError ? (
          <DataErrorNotice error={ctx.settingsError} />
        ) : (
          <SettingsForm currency={ctx.currency} taxYearStartMonth={ctx.taxYearStartMonth} />
        )}
      </Section>

      <Section id="ebay" title="eBay" icon={<Store size={18} className="text-accent" aria-hidden />}>
        <EbaySection ctx={ctx} result={isConnectResult(ebayResult) ? ebayResult : null} />
      </Section>

      <Section
        title="Download your records"
        icon={<Download size={18} className="text-accent" aria-hidden />}
      >
        <p className="mb-3 text-sm text-muted">
          A spreadsheet (CSV) you can open in Excel, Numbers or Google Sheets, or send to your
          accountant.
        </p>
        <form action="/export" method="get" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <div>
            <label htmlFor="export-type" className="label">
              What
            </label>
            <select id="export-type" name="type" className="input" defaultValue="sales">
              <option value="sales">Sales</option>
              <option value="purchases">Purchases</option>
              <option value="expenses">Expenses</option>
              <option value="listings">Listing costs (right now)</option>
              <option value="stock">Older stock items</option>
            </select>
          </div>
          <div>
            <label htmlFor="export-period" className="label">
              When
            </label>
            <select
              id="export-period"
              name="period"
              className="input"
              defaultValue="this-tax-year"
            >
              {periods.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.name} ({p.label})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn btn-secondary w-full">
              <Download size={16} aria-hidden /> Download
            </button>
          </div>
        </form>
      </Section>

      <Section
        title="Use it like an app"
        icon={<Smartphone size={18} className="text-accent" aria-hidden />}
      >
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Open this site in Safari on your iPhone.</li>
          <li>Tap the Share button, then &ldquo;Add to Home Screen&rdquo;.</li>
          <li>Open it from the new icon. It runs full screen, like an app.</li>
        </ol>
      </Section>

      <Section title="Account">
        <p className="mb-3 text-sm text-muted">
          Signed in as <span className="text-fg">{ctx.email}</span>
        </p>
        <form action={signOut}>
          <button type="submit" className="btn btn-secondary">
            <LogOut size={16} aria-hidden /> Sign out
          </button>
        </form>
      </Section>
    </>
  );
}

const TONES = {
  good: "border-accent/40 bg-accent-soft text-accent-strong",
  warn: "border-line bg-surface-2 text-fg",
  bad: "border-negative/40 text-negative",
} as const;

const BACKGROUND_TONES = {
  good: "mb-4 rounded-xl border border-accent/40 bg-accent-soft px-3 py-2 text-sm text-accent-strong",
  todo: "mb-4 text-[13px] text-muted",
  bad: "mb-4 rounded-xl border border-negative/40 px-3 py-2 text-sm text-negative",
} as const;

async function EbaySection({
  ctx,
  result,
}: {
  ctx: PageContext;
  result: keyof typeof CONNECT_RESULTS | null;
}) {
  const settings = readEbaySettings();
  const notice = result ? CONNECT_RESULTS[result] : null;
  const noticeBox = notice ? (
    <p role="status" className={`mb-3 rounded-xl border px-3 py-2 text-sm ${TONES[notice.tone]}`}>
      {notice.text}
      {result === "database" ? (
        <>
          {" "}
          <Link href="/setup-check/script" className="font-medium underline">
            Get the setup script
          </Link>
        </>
      ) : null}
    </p>
  ) : null;

  if (!settings.config) {
    const started = settings.missing.length < 3;
    return (
      <>
        {noticeBox}
        <p className="mb-3 text-sm text-muted">
          Bring your eBay sales in automatically, with eBay&rsquo;s fees and any refunds. It&rsquo;s a
          one-time setup of about 10 minutes in eBay&rsquo;s developer site and Vercel.
        </p>
        {started && settings.missing.length ? (
          <p className="mb-3 text-sm">Still to add in Vercel: {settings.missing.join(", ")}.</p>
        ) : null}
        {settings.problems.map((problem) => (
          <p key={problem} className="mb-3 text-sm text-negative">
            {problem}
          </p>
        ))}
        <Link href="/settings/ebay" className="btn btn-primary">
          Set up the eBay connection
        </Link>
      </>
    );
  }

  const { data: conn, error } = await ctx.supabase
    .from("ebay_connections")
    .select(
      "ebay_username, environment, last_synced_at, synced_through, backfill_from, needs_reconnect, last_error, currency, scopes, postage_error",
    )
    .maybeSingle();
  if (error) return <DataErrorNotice error={error} />;

  if (!conn) {
    return (
      <>
        {noticeBox}
        <p className="mb-3 text-sm text-muted">
          Sign in to eBay and agree to let this site read your orders, your listings, and the
          payments for postage labels you buy on eBay. It only reads: it can&rsquo;t change anything
          on eBay. Your sales from the start of last tax year come in first, then new ones whenever
          you open the site.
        </p>
        {settings.problems.map((problem) => (
          <p key={problem} className="mb-3 text-sm text-negative">
            {problem}
          </p>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <a href="/marketplace/connect" className="btn btn-primary">
            Connect eBay
          </a>
          <Link href="/settings/ebay" className="text-sm text-muted underline">
            Setup steps
          </Link>
        </div>
        <p className="mt-3 text-[13px] text-muted">
          If eBay shows &ldquo;Input request parameters are invalid&rdquo;, the App ID or RuName in
          Vercel doesn&rsquo;t match eBay&rsquo;s.{" "}
          <Link href="/settings/ebay#using" className="underline">
            Check what the site is using
          </Link>
          .
        </p>
      </>
    );
  }

  const report = await backgroundReport(await siteOrigin());
  const background = describeBackgroundStatus(report.status, report.now);

  return (
    <>
      {noticeBox}
      <p className="mb-2 text-sm">
        Connected to eBay{conn.ebay_username ? <> as <strong>{conn.ebay_username}</strong></> : null}
        {conn.environment === "sandbox" ? " (Sandbox)" : null}.
      </p>
      <div className="mb-3">
        <EbaySync
          lastSyncedAt={conn.last_synced_at}
          importing={!conn.synced_through}
          needsReconnect={conn.needs_reconnect}
          lastError={conn.last_error}
          showButton
        />
      </div>
      {conn.currency && conn.currency !== ctx.currency ? (
        <p className="mb-3 rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm">
          Your eBay sales are paid in {conn.currency}, but your books are set to {ctx.currency}.
          Change the currency under Preferences so the amounts read right.
        </p>
      ) : null}
      {!hasPostageAccess(conn.scopes) || !hasListingsAccess(conn.scopes) ? (
        <div className="mb-3 rounded-xl border border-line bg-surface-2 px-3 py-3 text-sm">
          <p className="font-medium">
            New:{" "}
            {!hasPostageAccess(conn.scopes)
              ? "postage costs and your listings from eBay"
              : "your eBay listings"}
          </p>
          <p className="mt-1 text-muted">
            {!hasPostageAccess(conn.scopes) ? (
              <>
                The site can fill in <strong className="text-fg">Postage paid</strong> on each sale
                you bought a postage label for on eBay, and show what you have for sale under{" "}
                <strong className="text-fg">Listings</strong>.
              </>
            ) : (
              <>
                The <strong className="text-fg">Listings</strong> tab shows what you have for sale
                on eBay, with prices and watchers.
              </>
            )}{" "}
            Tap the button and agree on eBay&rsquo;s page: it asks to see{" "}
            {!hasPostageAccess(conn.scopes) ? "your payments and listings" : "your listings"} too,
            which the site only reads.
          </p>
          <a href="/marketplace/connect" className="btn btn-primary mt-3">
            Reconnect eBay
          </a>
        </div>
      ) : conn.postage_error ? (
        <p className="mb-3 rounded-xl border border-line bg-warning-soft px-3 py-2 text-sm text-warning-fg">
          Postage costs: {conn.postage_error}
        </p>
      ) : null}
      <p className="mb-4 text-[13px] text-muted">
        {conn.backfill_from
          ? `Brings in sales from ${ctx.fmt.date(conn.backfill_from.slice(0, 10))} onwards. `
          : ""}
        {hasPostageAccess(conn.scopes)
          ? "New sales, refunds, eBay’s fees and the postage labels you buy on eBay"
          : "New sales, refunds and eBay’s fees"}
        {hasListingsAccess(conn.scopes) ? ", and your listings," : ""}{" "}
        come in whenever you open Overview or Sales
        {report.status.state === "on" ? ", and in the background" : ""}. Your own changes to a sale
        (title, item cost,
        notes) are kept, and so is postage paid you change, unless eBay&rsquo;s label charges for
        it change.
      </p>
      <p id="background" className={BACKGROUND_TONES[background.tone]}>
        {background.text}
      </p>
      <div className="flex flex-wrap gap-2">
        {conn.needs_reconnect ? (
          <a href="/marketplace/connect" className="btn btn-primary">
            Sign in to eBay again
          </a>
        ) : null}
        <form action={disconnectEbay}>
          <button type="submit" className="btn btn-secondary">
            Disconnect eBay
          </button>
        </form>
      </div>
    </>
  );
}
