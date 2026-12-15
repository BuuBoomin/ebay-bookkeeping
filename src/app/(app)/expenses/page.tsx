import { Paperclip } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import {
  AddButton,
  EmptyState,
  List,
  ListRow,
  LoadingList,
  PageHeader,
  PeriodPicker,
} from "@/components/ui";
import { toCents } from "@/lib/money";
import { allPeriods, resolvePeriod } from "@/lib/periods";
import { getContext } from "@/lib/session";
import { DataErrorNotice } from "@/components/data-error-notice";

export const metadata: Metadata = { title: "Expenses" };

export default function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  return (
    <Suspense fallback={<LoadingList />}>
      <ExpensesList searchParams={searchParams} />
    </Suspense>
  );
}

async function ExpensesList({ searchParams }: Pick<PageProps<"/expenses">, "searchParams">) {
  const ctx = await getContext();
  const { period: periodKey } = await searchParams;
  const period = resolvePeriod(
    typeof periodKey === "string" ? periodKey : null,
    ctx.today,
    ctx.taxYearStartMonth,
  );

  let query = ctx.supabase
    .from("expenses")
    .select("id, spent_on, category, description, amount, receipt_path")
    .order("spent_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1000);
  if (period.start) query = query.gte("spent_on", period.start);
  if (period.end) query = query.lte("spent_on", period.end);
  const { data: expenses, error } = await query;
  if (error) return <DataErrorNotice error={error} />;

  const total = expenses.reduce((sum, e) => sum + toCents(e.amount), 0);

  return (
    <>
      <PageHeader
        title="Expenses"
        subtitle={
          expenses.length
            ? `${expenses.length} ${expenses.length === 1 ? "expense" : "expenses"} · ${ctx.fmt.money(total)}`
            : period.label
        }
        action={<AddButton href="/expenses/new" label="Expense" />}
      />
      <PeriodPicker
        periods={allPeriods(ctx.today, ctx.taxYearStartMonth)}
        current={period}
        basePath="/expenses"
      />
      {expenses.length === 0 ? (
        <EmptyState
          title={`No expenses in ${period.label === "All time" ? "your books yet" : period.label}`}
          body="Track running costs like mailers, tape, fuel and your eBay store subscription."
          action={<AddButton href="/expenses/new" label="Add an expense" />}
        />
      ) : (
        <List>
          {expenses.map((e) => (
            <ListRow
              key={e.id}
              href={`/expenses/${e.id}`}
              title={e.description || e.category}
              meta={
                <>
                  {ctx.fmt.date(e.spent_on)}
                  {e.description ? ` · ${e.category}` : ""}
                  {e.receipt_path ? (
                    <Paperclip size={13} className="ml-1 inline align-[-2px]" aria-label="Has receipt" />
                  ) : null}
                </>
              }
              amount={ctx.fmt.amount(e.amount)}
            />
          ))}
        </List>
      )}
    </>
  );
}
