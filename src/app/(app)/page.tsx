import { Boxes, MessageCircle, Plus, ScanSearch } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import {
  List,
  ListRow,
  PageHeader,
  PeriodPicker,
  StatTile,
} from "@/components/ui";
import { saleIncomeCents, saleProfitCents, summarize } from "@/lib/calc";
import { channelLabel } from "@/lib/constants";
import { guessSettings } from "@/lib/guess-settings";
import { toCents } from "@/lib/money";
import { allPeriods, resolvePeriod } from "@/lib/periods";
import { features } from "@/lib/features";
import { getContext } from "@/lib/session";
import { EbayStatus } from "@/components/ebay-status";
import { SettingsForm } from "./settings/settings-form";
import { DataErrorNotice } from "@/components/data-error-notice";

export default function DashboardPage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<LoadingDashboard />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const ctx = await getContext();
  const { period: periodKey } = await searchParams;
  const period = resolvePeriod(
    typeof periodKey === "string" ? periodKey : null,
    ctx.today,
    ctx.taxYearStartMonth,
  );
  const range = {
    ...(period.start ? { p_start: period.start } : {}),
    ...(period.end ? { p_end: period.end } : {}),
  };

  const [summaryRes, monthlyRes, recentRes] = await Promise.all([
    ctx.supabase.rpc("period_summary", range).single(),
    ctx.supabase.rpc("monthly_summary", range),
    ctx.supabase
      .from("sales")
      .select(
        "id, sold_on, title, channel, sale_price, shipping_charged, refunded, fees, shipping_cost, cost_of_goods",
      )
      .order("sold_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  if (summaryRes.error) return <DataErrorNotice error={summaryRes.error} />;
  if (monthlyRes.error) return <DataErrorNotice error={monthlyRes.error} />;
  if (recentRes.error) return <DataErrorNotice error={recentRes.error} />;

  const s = summarize(summaryRes.data);
  const months = monthlyRes.data;
  const recent = recentRes.data;
  const money = ctx.fmt.money;
  const guess = guessSettings(ctx.timeZone);

  return (
    <>
      <PageHeader title="Overview" subtitle={period.label} />
      <Suspense fallback={null}>
        <EbayStatus ctx={ctx} />
      </Suspense>

      {!ctx.hasSettings ? (
        <section className="card mb-5 border-accent/40 p-4" aria-labelledby="setup-heading">
          <h2 id="setup-heading" className="font-semibold">
            Welcome! Two quick questions
          </h2>
          <p className="mb-4 mt-0.5 text-sm text-muted">
            This sets how amounts are shown and what &ldquo;this tax year&rdquo; means. You can
            change it later in Settings.
          </p>
          <SettingsForm
            currency={guess.currency}
            taxYearStartMonth={guess.taxYearStartMonth}
            submitLabel="Save and continue"
          />
        </section>
      ) : null}

      <PeriodPicker
        periods={allPeriods(ctx.today, ctx.taxYearStartMonth)}
        current={period}
        basePath="/"
      />

      <section className="card mb-3 p-5" aria-label="Profit">
        <p className="text-sm text-muted">Profit</p>
        <p
          className={`num mt-1 text-4xl font-semibold tracking-tight ${
            s.cashProfit < 0 ? "text-negative" : "text-fg"
          }`}
        >
          {money(s.cashProfit)}
        </p>
        <p className="mt-1 text-[13px] text-muted">
          Money in from sales, minus fees, postage, stock bought and expenses.
        </p>
        <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-line pt-3">
          <p className="text-sm text-muted">
            Profit on items sold
            <span className="block text-xs">Counts what each sold item cost you</span>
          </p>
          <p
            className={`num text-lg font-semibold ${s.itemProfit < 0 ? "text-negative" : "text-positive"}`}
          >
            {money(s.itemProfit)}
          </p>
        </div>
      </section>

      <div className="mb-3 grid grid-cols-2 gap-3">
        <StatTile
          label="Sales"
          value={money(s.income)}
          hint={`${s.salesCount} ${s.salesCount === 1 ? "sale" : "sales"}`}
        />
        <StatTile label="Fees & postage" value={money(s.sellingCosts)} />
        <StatTile label="Stock bought" value={money(s.purchases)} />
        <StatTile label="Expenses" value={money(s.expenses)} />
      </div>

      <Link
        href="/stock"
        className="card mb-5 flex items-center gap-3 p-4 transition-colors hover:bg-surface-2"
      >
        <Boxes size={20} className="text-accent" aria-hidden />
        <p className="flex-1 text-sm">
          <span className="font-medium">
            {s.stockCount} unsold {s.stockCount === 1 ? "item" : "items"}
          </span>
          <span className="text-muted"> in stock</span>
        </p>
        <p className="num text-sm text-muted">{money(s.stockCost)} cost</p>
      </Link>

      <AssistantActions />

      <div className="mb-6 grid grid-cols-3 gap-2">
        <QuickAdd href="/sales/new" label="Sale" />
        <QuickAdd href="/purchases/new" label="Purchase" />
        <QuickAdd href="/expenses/new" label="Expense" />
      </div>

      {months.length > 1 ? (
        <section className="mb-6" aria-labelledby="months-heading">
          <h2 id="months-heading" className="mb-2 font-semibold">
            By month
          </h2>
          <div className="card overflow-x-auto">
            <table className="num w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[13px] text-muted">
                  <th scope="col" className="px-4 py-2.5 font-medium">Month</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">Sales</th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">Costs</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {months.map((m) => {
                  const income = toCents(m.income);
                  const costs =
                    toCents(m.selling_costs) + toCents(m.purchases_total) + toCents(m.expenses_total);
                  const profit = income - costs;
                  return (
                    <tr key={m.month}>
                      <th scope="row" className="px-4 py-2.5 text-left font-normal whitespace-nowrap">
                        {ctx.fmt.month(m.month)}
                      </th>
                      <td className="px-2 py-2.5 text-right">{money(income)}</td>
                      <td className="px-2 py-2.5 text-right text-muted">{money(costs)}</td>
                      <td
                        className={`px-4 py-2.5 text-right font-medium ${profit < 0 ? "text-negative" : ""}`}
                      >
                        {money(profit)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section aria-labelledby="recent-heading">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 id="recent-heading" className="font-semibold">
            Recent sales
          </h2>
          {recent.length ? (
            <Link href="/sales" className="text-sm text-accent">
              See all
            </Link>
          ) : null}
        </div>
        {recent.length ? (
          <List>
            {recent.map((sale) => {
              const p = saleProfitCents(sale);
              return (
                <ListRow
                  key={sale.id}
                  href={`/sales/${sale.id}`}
                  title={sale.title}
                  meta={`${ctx.fmt.date(sale.sold_on)} · ${channelLabel(sale.channel)}`}
                  amount={money(saleIncomeCents(sale))}
                  sub={`${p >= 0 ? "+" : ""}${money(p)}`}
                  subTone={p < 0 ? "negative" : "positive"}
                />
              );
            })}
          </List>
        ) : (
          <p className="card p-4 text-sm text-muted">
            No sales yet. Record one by hand, or connect eBay in Settings.
          </p>
        )}
      </section>
    </>
  );
}

function AssistantActions() {
  const on = features();
  if (!on.analyze && !on.assistant) return null;
  return (
    <div className={`mb-3 grid gap-2 ${on.analyze && on.assistant ? "grid-cols-2" : "grid-cols-1"}`}>
      {on.analyze ? (
        <Link href="/analyze" className="btn btn-primary h-12 px-2 text-sm">
          <ScanSearch size={18} aria-hidden />
          Analyze a listing
        </Link>
      ) : null}
      {on.assistant ? (
        <Link href="/ask" className="btn btn-secondary h-12 px-2 text-sm">
          <MessageCircle size={18} className="text-accent" aria-hidden />
          Ask Resale Ledger
        </Link>
      ) : null}
    </div>
  );
}

function QuickAdd({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="btn btn-secondary h-11 px-2 text-sm">
      <Plus size={16} className="text-accent" aria-hidden />
      {label}
    </Link>
  );
}

function LoadingDashboard() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="mb-4 h-8 w-40 animate-pulse rounded-lg bg-surface-2" />
      <div className="mb-4 flex gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-9 w-24 animate-pulse rounded-full bg-surface-2" />
        ))}
      </div>
      <div className="card mb-3 h-44 animate-pulse" />
      <div className="grid grid-cols-2 gap-3">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="card h-20 animate-pulse" />
        ))}
      </div>
    </div>
  );
}
