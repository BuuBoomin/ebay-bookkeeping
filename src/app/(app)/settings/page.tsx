import { Download, LogOut, Smartphone, Store } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { DataErrorNotice } from "@/components/data-error-notice";
import { LoadingForm, PageHeader } from "@/components/ui";
import { allPeriods } from "@/lib/periods";
import { getContext } from "@/lib/session";
import { signOut } from "./actions";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" />
      <Suspense fallback={<LoadingForm />}>
        <Settings />
      </Suspense>
    </>
  );
}

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="card mb-4 p-4 sm:p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

async function Settings() {
  const ctx = await getContext();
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

      <Section title="eBay" icon={<Store size={18} className="text-accent" aria-hidden />}>
        <p className="text-sm text-muted">
          Connecting your eBay account to bring in sales, fees and payouts automatically is the
          next step. Until then, you can record eBay sales by hand.
        </p>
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
              <option value="stock">Stock (all items)</option>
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
