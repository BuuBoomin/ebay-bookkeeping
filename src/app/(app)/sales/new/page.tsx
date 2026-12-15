import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink, LoadingForm, PageHeader } from "@/components/ui";
import { isUuid } from "@/lib/form";
import { currencySymbol } from "@/lib/money";
import { getContext } from "@/lib/session";
import { saleChoices } from "../choices";
import { SaleForm } from "../sale-form";
import { DataErrorNotice } from "@/components/data-error-notice";

export const metadata: Metadata = { title: "New sale" };

export default function NewSalePage({ searchParams }: PageProps<"/sales/new">) {
  return (
    <>
      <BackLink href="/sales" label="Sales" />
      <PageHeader title="Record a sale" />
      <Suspense fallback={<LoadingForm />}>
        <NewSale searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function NewSale({ searchParams }: Pick<PageProps<"/sales/new">, "searchParams">) {
  const ctx = await getContext();
  const { item, listing } = await searchParams;
  const { stock, listings, error } = await saleChoices(ctx);
  if (error) return <DataErrorNotice error={error} />;

  const preselected = isUuid(item) ? stock.find((s) => s.id === item) : undefined;
  // "Sold in person" from a listing on the Listings tab.
  const fromListing = typeof listing === "string" ? listings.find((l) => l.itemId === listing) : undefined;

  return (
    <SaleForm
      currency={ctx.currency}
      symbol={currencySymbol(ctx.currency)}
      stock={stock}
      listings={listings}
      sale={{
        channel: fromListing ? "in_person" : "ebay",
        title: preselected?.name ?? fromListing?.title ?? "",
        sold_on: ctx.today,
        item_id: preselected?.id ?? null,
        ebay_item_id: fromListing?.itemId ?? null,
        sale_price: 0,
        shipping_charged: 0,
        fees: 0,
        shipping_cost: 0,
        refunded: 0,
        cost_of_goods: 0,
        notes: "",
      }}
    />
  );
}
