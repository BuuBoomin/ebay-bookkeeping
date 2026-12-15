import { Tag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeleteButton } from "@/components/form-fields";
import { BackLink, LoadingForm, PageHeader } from "@/components/ui";
import { isUuid } from "@/lib/form";
import { currencySymbol } from "@/lib/money";
import { getContext } from "@/lib/session";
import { deleteItem } from "../actions";
import { ItemForm } from "../item-form";
import { purchaseOptions } from "../purchase-options";
import { DataErrorNotice } from "@/components/data-error-notice";

export const metadata: Metadata = { title: "Item" };

export default function ItemPage({ params }: PageProps<"/stock/[id]">) {
  return (
    <>
      <BackLink href="/stock" label="Stock" />
      <Suspense fallback={<LoadingForm />}>
        <EditItem params={params} />
      </Suspense>
    </>
  );
}

async function EditItem({ params }: Pick<PageProps<"/stock/[id]">, "params">) {
  const ctx = await getContext();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const [{ data: item, error }, { data: sale }] = await Promise.all([
    ctx.supabase.from("items").select("*").eq("id", id).maybeSingle(),
    ctx.supabase.from("sales").select("id").eq("item_id", id).maybeSingle(),
  ]);
  if (error) return <DataErrorNotice error={error} />;
  if (!item) notFound();
  const purchases = await purchaseOptions(ctx, item.purchase_id);

  return (
    <>
      <PageHeader
        title="Edit item"
        action={
          item.status !== "sold" ? (
            <Link href={`/sales/new?item=${item.id}`} className="btn btn-primary h-10 px-3.5 text-sm">
              <Tag size={16} aria-hidden /> Record sale
            </Link>
          ) : null
        }
      />
      <ItemForm
        item={item}
        purchases={purchases}
        saleId={sale?.id ?? null}
        symbol={currencySymbol(ctx.currency)}
      />
      <div className="mt-8 border-t border-line pt-5">
        <DeleteButton action={deleteItem} id={item.id} what="item" />
      </div>
    </>
  );
}
