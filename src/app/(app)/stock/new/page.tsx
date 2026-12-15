import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink, LoadingForm, PageHeader } from "@/components/ui";
import { isUuid } from "@/lib/form";
import { currencySymbol } from "@/lib/money";
import { getContext } from "@/lib/session";
import { ItemForm } from "../item-form";
import { purchaseOptions } from "../purchase-options";

export const metadata: Metadata = { title: "New item" };

export default function NewItemPage({ searchParams }: PageProps<"/stock/new">) {
  return (
    <>
      <BackLink href="/stock" label="Stock" />
      <PageHeader title="Add an item" />
      <Suspense fallback={<LoadingForm />}>
        <NewItem searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function NewItem({ searchParams }: Pick<PageProps<"/stock/new">, "searchParams">) {
  const ctx = await getContext();
  const { purchase } = await searchParams;
  const purchaseId = isUuid(purchase) ? purchase : null;
  const purchases = await purchaseOptions(ctx, purchaseId);

  return (
    <ItemForm
      symbol={currencySymbol(ctx.currency)}
      purchases={purchases}
      saleId={null}
      item={{ name: "", cost: 0, status: "in_stock", purchase_id: purchaseId, notes: "" }}
    />
  );
}
