import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  AddButton,
  BackLink,
  Badge,
  EmptyState,
  List,
  ListRow,
  LoadingList,
  PageHeader,
} from "@/components/ui";
import { statusLabel } from "@/lib/constants";
import { toCents } from "@/lib/money";
import { getContext } from "@/lib/session";
import { DataErrorNotice } from "@/components/data-error-notice";

export const metadata: Metadata = { title: "Stock" };

const FILTERS = [
  { key: "unsold", label: "Unsold", statuses: ["in_stock", "listed"] },
  { key: "sold", label: "Sold", statuses: ["sold"] },
  { key: "written_off", label: "Written off", statuses: ["written_off"] },
  { key: "all", label: "All", statuses: ["in_stock", "listed", "sold", "written_off"] },
] as const;

export default function StockPage({ searchParams }: PageProps<"/stock">) {
  return (
    <Suspense fallback={<LoadingList />}>
      <StockList searchParams={searchParams} />
    </Suspense>
  );
}

async function StockList({ searchParams }: Pick<PageProps<"/stock">, "searchParams">) {
  const ctx = await getContext();
  const { show } = await searchParams;
  const filter = FILTERS.find((f) => f.key === show) ?? FILTERS[0];

  const { data: items, error } = await ctx.supabase
    .from("items")
    .select("id, name, cost, status, purchases(purchased_on, source, description)")
    .in("status", [...filter.statuses])
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) return <DataErrorNotice error={error} />;

  const total = items.reduce((sum, i) => sum + toCents(i.cost), 0);

  return (
    <>
      <BackLink href="/listings" label="Listings" />
      <PageHeader
        title="Stock"
        subtitle={
          items.length
            ? `${items.length} ${items.length === 1 ? "item" : "items"} · ${ctx.fmt.money(total)} cost`
            : "Things you have to sell"
        }
        action={<AddButton href="/stock/new" label="Item" />}
      />
      <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/stock?show=${f.key}`}
            className="chip"
            aria-current={f.key === filter.key ? "true" : undefined}
            replace
            scroll={false}
          >
            {f.label}
          </Link>
        ))}
      </div>
      {items.length === 0 ? (
        <EmptyState
          title={filter.key === "unsold" ? "No unsold stock" : "Nothing here"}
          body="Items you add to a purchase show up here, so you know what each one cost when it sells."
          action={<AddButton href="/stock/new" label="Add an item" />}
        />
      ) : (
        <List>
          {items.map((item) => (
            <ListRow
              key={item.id}
              href={`/stock/${item.id}`}
              title={item.name}
              meta={
                item.purchases
                  ? `${ctx.fmt.date(item.purchases.purchased_on)} · ${item.purchases.source || item.purchases.description}`
                  : "Not linked to a purchase"
              }
              amount={ctx.fmt.amount(item.cost)}
              badge={
                <Badge tone={item.status === "listed" ? "accent" : "muted"}>
                  {statusLabel(item.status)}
                </Badge>
              }
            />
          ))}
        </List>
      )}
    </>
  );
}
