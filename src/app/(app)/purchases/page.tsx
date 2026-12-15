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

export const metadata: Metadata = { title: "Purchases" };

export default function PurchasesPage({ searchParams }: PageProps<"/purchases">) {
  return (
    <Suspense fallback={<LoadingList />}>
      <PurchasesList searchParams={searchParams} />
    </Suspense>
  );
}

async function PurchasesList({ searchParams }: Pick<PageProps<"/purchases">, "searchParams">) {
  const ctx = await getContext();
  const { period: periodKey } = await searchParams;
  const period = resolvePeriod(
    typeof periodKey === "string" ? periodKey : null,
    ctx.today,
    ctx.taxYearStartMonth,
  );

  let query = ctx.supabase
    .from("purchases")
    .select("id, purchased_on, source, description, total_cost, receipt_path, items(count)")
    .order("purchased_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1000);
  if (period.start) query = query.gte("purchased_on", period.start);
  if (period.end) query = query.lte("purchased_on", period.end);
  const { data: purchases, error } = await query;
  if (error) return <DataErrorNotice error={error} />;

  const total = purchases.reduce((sum, p) => sum + toCents(p.total_cost), 0);

  return (
    <>
      <PageHeader
        title="Purchases"
        subtitle={
          purchases.length
            ? `${purchases.length} ${purchases.length === 1 ? "purchase" : "purchases"} · ${ctx.fmt.money(total)} spent`
            : period.label
        }
        action={<AddButton href="/purchases/new" label="Purchase" />}
      />
      <PeriodPicker
        periods={allPeriods(ctx.today, ctx.taxYearStartMonth)}
        current={period}
        basePath="/purchases"
      />
      {purchases.length === 0 ? (
        <EmptyState
          title={`No purchases in ${period.label === "All time" ? "your books yet" : period.label}`}
          body="Record what you paid for things to resell, from a single item to a whole box at a garage sale. Or tap Add cost on a listing and it lands here."
          action={<AddButton href="/purchases/new" label="Add a purchase" />}
        />
      ) : (
        <List>
          {purchases.map((p) => {
            const itemCount = p.items[0]?.count ?? 0;
            const meta = [
              ctx.fmt.date(p.purchased_on),
              p.description ? p.source : "",
              itemCount ? `${itemCount} ${itemCount === 1 ? "item" : "items"}` : "",
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <ListRow
                key={p.id}
                href={`/purchases/${p.id}`}
                title={p.description || p.source}
                meta={
                  <>
                    {meta}
                    {p.receipt_path ? (
                      <Paperclip
                        size={13}
                        className="ml-1 inline align-[-2px]"
                        aria-label="Has receipt"
                      />
                    ) : null}
                  </>
                }
                amount={ctx.fmt.amount(p.total_cost)}
              />
            );
          })}
        </List>
      )}
    </>
  );
}
