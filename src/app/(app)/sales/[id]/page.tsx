import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeleteButton } from "@/components/form-fields";
import { BackLink, LoadingForm, PageHeader } from "@/components/ui";
import { isUuid } from "@/lib/form";
import { currencySymbol } from "@/lib/money";
import { getContext } from "@/lib/session";
import { deleteSale } from "../actions";
import { SaleForm } from "../sale-form";
import { DataErrorNotice } from "@/components/data-error-notice";

export const metadata: Metadata = { title: "Sale" };

export default function SalePage({ params }: PageProps<"/sales/[id]">) {
  return (
    <>
      <BackLink href="/sales" label="Sales" />
      <Suspense fallback={<LoadingForm />}>
        <EditSale params={params} />
      </Suspense>
    </>
  );
}

async function EditSale({ params }: Pick<PageProps<"/sales/[id]">, "params">) {
  const ctx = await getContext();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { data: sale, error: saleError } = await ctx.supabase
    .from("sales")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (saleError) return <DataErrorNotice error={saleError} />;
  if (!sale) notFound();

  // Unsold stock, plus the item already linked to this sale.
  const { data: stock, error } = await ctx.supabase
    .from("items")
    .select("id, name, cost")
    .or(
      sale.item_id
        ? `status.in.(in_stock,listed),id.eq.${sale.item_id}`
        : "status.in.(in_stock,listed)",
    )
    .order("name");
  if (error) return <DataErrorNotice error={error} />;

  return (
    <>
      <PageHeader title="Edit sale" subtitle={ctx.fmt.date(sale.sold_on)} />
      <SaleForm
        currency={ctx.currency}
        symbol={currencySymbol(ctx.currency)}
        stock={stock}
        sale={sale}
      />
      <div className="mt-8 border-t border-line pt-5">
        <DeleteButton action={deleteSale} id={sale.id} what="sale" />
      </div>
    </>
  );
}
