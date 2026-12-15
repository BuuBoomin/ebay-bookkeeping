import type { Metadata } from "next";
import { Suspense } from "react";
import {
  AddButton,
  Badge,
  EmptyState,
  List,
  ListRow,
  LoadingList,
  PageHeader,
  PeriodPicker,
} from "@/components/ui";
import { saleIncomeCents, saleProfitCents } from "@/lib/calc";
import { channelLabel } from "@/lib/constants";
import { allPeriods, resolvePeriod } from "@/lib/periods";
import { getContext } from "@/lib/session";
import { DataErrorNotice } from "@/components/data-error-notice";
import { EbayStatus } from "@/components/ebay-status";

export const metadata: Metadata = { title: "Sales" };

export default function SalesPage({ searchParams }: PageProps<"/sales">) {
  return (
    <Suspense fallback={<LoadingList />}>
      <SalesList searchParams={searchParams} />
    </Suspense>
  );
}

async function SalesList({ searchParams }: Pick<PageProps<"/sales">, "searchParams">) {
  const ctx = await getContext();
  const { period: periodKey } = await searchParams;
  const period = resolvePeriod(
    typeof periodKey === "string" ? periodKey : null,
    ctx.today,
    ctx.taxYearStartMonth,
  );

  let query = ctx.supabase
    .from("sales")
    .select(
      "id, sold_on, title, channel, item_id, sale_price, shipping_charged, refunded, fees, shipping_cost, cost_of_goods",
    )
    .order("sold_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1000);
  if (period.start) query = query.gte("sold_on", period.start);
  if (period.end) query = query.lte("sold_on", period.end);
  const { data: sales, error } = await query;
  if (error) return <DataErrorNotice error={error} />;

  const income = sales.reduce((sum, s) => sum + saleIncomeCents(s), 0);
  const profit = sales.reduce((sum, s) => sum + saleProfitCents(s), 0);

  return (
    <>
      <PageHeader
        title="Sales"
        subtitle={
          sales.length
            ? `${sales.length} ${sales.length === 1 ? "sale" : "sales"} · ${ctx.fmt.money(income)} · ${ctx.fmt.money(profit)} profit`
            : period.label
        }
        action={<AddButton href="/sales/new" label="Sale" />}
      />
      <Suspense fallback={null}>
        <EbayStatus ctx={ctx} />
      </Suspense>
      <PeriodPicker
        periods={allPeriods(ctx.today, ctx.taxYearStartMonth)}
        current={period}
        basePath="/sales"
      />
      {sales.length === 0 ? (
        <EmptyState
          title={`No sales in ${period.label === "All time" ? "your books yet" : period.label}`}
          body="Record a sale by hand, or connect eBay in Settings to bring them in automatically."
          action={<AddButton href="/sales/new" label="Record a sale" />}
        />
      ) : (
        <List>
          {sales.map((s) => {
            const p = saleProfitCents(s);
            return (
              <ListRow
                key={s.id}
                href={`/sales/${s.id}`}
                title={s.title}
                meta={
                  <>
                    {ctx.fmt.date(s.sold_on)} · {channelLabel(s.channel)}
                    {s.refunded > 0 ? (
                      <>
                        {" "}
                        <Badge tone="muted">Refund</Badge>
                      </>
                    ) : null}
                    {!s.item_id && s.cost_of_goods === 0 ? (
                      <>
                        {" "}
                        <Badge tone="muted">No item cost</Badge>
                      </>
                    ) : null}
                  </>
                }
                amount={ctx.fmt.money(saleIncomeCents(s))}
                sub={`${p >= 0 ? "+" : ""}${ctx.fmt.money(p)}`}
                subTone={p < 0 ? "negative" : "positive"}
              />
            );
          })}
        </List>
      )}
    </>
  );
}
