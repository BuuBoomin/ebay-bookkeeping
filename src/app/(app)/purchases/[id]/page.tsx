import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeleteButton } from "@/components/form-fields";
import { Badge, BackLink, List, ListRow, LoadingForm, PageHeader } from "@/components/ui";
import { statusLabel } from "@/lib/constants";
import { saleIncomeCents, saleProfitCents } from "@/lib/calc";
import { isUuid } from "@/lib/form";
import { currencySymbol, toCents } from "@/lib/money";
import { signedReceiptUrl } from "@/lib/receipts";
import { getContext } from "@/lib/session";
import { deletePurchase } from "../actions";
import { PurchaseForm } from "../purchase-form";
import { DataErrorNotice } from "@/components/data-error-notice";

export const metadata: Metadata = { title: "Purchase" };

export default function PurchasePage({ params, searchParams }: PageProps<"/purchases/[id]">) {
  return (
    <>
      <BackLink href="/purchases" label="Purchases" />
      <Suspense fallback={<LoadingForm />}>
        <EditPurchase params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function EditPurchase({
  params,
  searchParams,
}: Pick<PageProps<"/purchases/[id]">, "params" | "searchParams">) {
  const ctx = await getContext();
  const { id } = await params;
  const { delete: deleteResult } = await searchParams;
  if (!isUuid(id)) notFound();

  const [{ data: purchase, error }, { data: items }, { data: costs }] = await Promise.all([
    ctx.supabase.from("purchases").select("*").eq("id", id).maybeSingle(),
    ctx.supabase
      .from("items")
      .select("id, name, cost, status")
      .eq("purchase_id", id)
      .order("created_at"),
    // Missing until the latest setup script has been run: then there's just nothing linked.
    ctx.supabase
      .from("ebay_listing_cost_status")
      .select("id, ebay_item_id, title, quantity, cost, units_sold, units_left")
      .eq("purchase_id", id)
      .order("created_at"),
  ]);
  if (error) return <DataErrorNotice error={error} />;
  if (!purchase) notFound();

  const costIds = (costs ?? []).map((c) => c.id);
  const itemIds = (costs ?? []).map((c) => c.ebay_item_id);
  const [receiptUrl, { data: listings }, { data: sales }] = await Promise.all([
    signedReceiptUrl(ctx.supabase, purchase.receipt_path),
    itemIds.length
      ? ctx.supabase.from("ebay_listings").select("item_id, url").in("item_id", itemIds)
      : Promise.resolve({ data: [] }),
    costIds.length
      ? ctx.supabase
          .from("sales")
          .select("id, title, sold_on, quantity, sale_price, shipping_charged, refunded, fees, shipping_cost, cost_of_goods")
          .in("listing_cost_id", costIds)
          .order("sold_on", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);
  const live = new Map((listings ?? []).map((l) => [l.item_id, l.url]));

  const totalCents = toCents(purchase.total_cost);
  const toListings = (costs ?? []).reduce((sum, c) => sum + toCents(c.cost), 0);
  const toItems = (items ?? []).reduce((sum, i) => sum + toCents(i.cost), 0);
  const unassigned = totalCents - toListings - toItems;
  const soldCost = (sales ?? []).reduce((sum, s) => sum + toCents(s.cost_of_goods), 0);
  const linked = (costs?.length ?? 0) > 0;

  return (
    <>
      <PageHeader title="Edit purchase" subtitle={ctx.fmt.date(purchase.purchased_on)} />
      <PurchaseForm
        purchase={purchase}
        userId={ctx.userId}
        receiptUrl={receiptUrl}
        currency={ctx.currency}
        symbol={currencySymbol(ctx.currency)}
      />

      <section className="mt-8" aria-labelledby="where-heading">
        <h2 id="where-heading" className="mb-2 font-semibold">
          Where this cost went
        </h2>
        <dl className="card num divide-y divide-line text-sm">
          <Line label="Paid" value={ctx.fmt.money(totalCents)} />
          <Line label="On eBay listings" value={ctx.fmt.money(toListings)} />
          {toItems > 0 ? <Line label="On older stock items" value={ctx.fmt.money(toItems)} /> : null}
          <Line label="Already sold" value={ctx.fmt.money(soldCost)} />
          <Line
            label="Not assigned yet"
            value={ctx.fmt.money(unassigned)}
            tone={unassigned > 0 ? "warning" : undefined}
          />
        </dl>
        <p className="mt-2 text-[13px] text-muted">
          Your profit counts this purchase once, when you paid for it. Assigning it to listings
          only moves its cost onto the sales, for profit on items sold.
        </p>
      </section>

      <section className="mt-8" aria-labelledby="listings-heading">
        <div className="mb-2 flex items-end justify-between gap-3">
          <h2 id="listings-heading" className="font-semibold">
            eBay listings
          </h2>
          <Link href="/listings?show=missing" className="text-sm text-accent">
            Add to a listing
          </Link>
        </div>
        {linked ? (
          <List>
            {costs!.map((c) => {
              const url = live.get(c.ebay_item_id);
              return (
                <ListRow
                  key={c.id}
                  href={url !== undefined ? `/listings?q=${encodeURIComponent(c.title.slice(0, 60))}` : "/listings#ended-heading"}
                  title={c.title || `eBay item ${c.ebay_item_id}`}
                  meta={
                    <>
                      {c.quantity > 1 ? `${c.units_sold ?? 0} of ${c.quantity} sold` : (c.units_sold ?? 0) > 0 ? "Sold" : "Not sold yet"}
                      {url === undefined && (c.units_left ?? 0) > 0 ? " · listing ended" : null}
                    </>
                  }
                  amount={ctx.fmt.amount(c.cost)}
                  badge={
                    url !== undefined ? <Badge tone="accent">Listed</Badge> : <Badge tone="muted">Ended</Badge>
                  }
                />
              );
            })}
          </List>
        ) : (
          <p className="text-sm text-muted">
            Not linked to a listing yet. On Listings, tap Add cost, then Existing purchase.
          </p>
        )}
      </section>

      {sales?.length ? (
        <section className="mt-8" aria-labelledby="sales-heading">
          <h2 id="sales-heading" className="mb-2 font-semibold">
            Sold
          </h2>
          <List>
            {sales.map((s) => {
              const p = saleProfitCents(s);
              return (
                <ListRow
                  key={s.id}
                  href={`/sales/${s.id}`}
                  title={s.title}
                  meta={`${ctx.fmt.date(s.sold_on)}${(s.quantity ?? 1) > 1 ? ` · ${s.quantity} sold` : ""} · cost ${ctx.fmt.amount(s.cost_of_goods)}`}
                  amount={ctx.fmt.money(saleIncomeCents(s))}
                  sub={`${p >= 0 ? "+" : ""}${ctx.fmt.money(p)}`}
                  subTone={p < 0 ? "negative" : "positive"}
                />
              );
            })}
          </List>
        </section>
      ) : null}

      {items?.length ? (
        <section className="mt-8" aria-labelledby="items-heading">
          <h2 id="items-heading" className="mb-2 font-semibold">
            Older stock items
          </h2>
          <ul className="card divide-y divide-line text-sm">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                <Badge tone={item.status === "sold" ? "accent" : "muted"}>{statusLabel(item.status)}</Badge>
                <span className="num">{ctx.fmt.amount(item.cost)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[13px] text-muted">From before stock moved to Listings. Kept as they were.</p>
        </section>
      ) : null}

      <div className="mt-8 border-t border-line pt-5">
        {linked ? (
          <p className="text-sm text-muted">
            This purchase is linked to eBay listings, so it can&rsquo;t be deleted. To delete it,
            remove its cost from those listings first. Once something has sold, it stays linked so
            your profit stays right.
          </p>
        ) : (
          <>
            {deleteResult === "blocked" ? (
              <p role="alert" className="mb-3 text-sm text-negative">
                That purchase couldn&rsquo;t be deleted because it&rsquo;s linked to an eBay
                listing.
              </p>
            ) : null}
            <DeleteButton action={deletePurchase} id={purchase.id} what="purchase" />
          </>
        )}
      </div>
    </>
  );
}

function Line({ label, value, tone }: { label: string; value: string; tone?: "warning" }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-4 py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd className={tone === "warning" ? "font-medium text-warning-fg" : "font-medium"}>{value}</dd>
    </div>
  );
}
