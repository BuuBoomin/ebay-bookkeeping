import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeleteButton } from "@/components/form-fields";
import { Badge, BackLink, List, ListRow, LoadingForm, PageHeader } from "@/components/ui";
import { statusLabel } from "@/lib/constants";
import { isUuid } from "@/lib/form";
import { currencySymbol, toCents } from "@/lib/money";
import { signedReceiptUrl } from "@/lib/receipts";
import { getContext } from "@/lib/session";
import { deletePurchase } from "../actions";
import { PurchaseForm } from "../purchase-form";
import { DataErrorNotice } from "@/components/data-error-notice";

export const metadata: Metadata = { title: "Purchase" };

export default function PurchasePage({ params }: PageProps<"/purchases/[id]">) {
  return (
    <>
      <BackLink href="/purchases" label="Purchases" />
      <Suspense fallback={<LoadingForm />}>
        <EditPurchase params={params} />
      </Suspense>
    </>
  );
}

async function EditPurchase({ params }: Pick<PageProps<"/purchases/[id]">, "params">) {
  const ctx = await getContext();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const [{ data: purchase, error }, { data: items }] = await Promise.all([
    ctx.supabase.from("purchases").select("*").eq("id", id).maybeSingle(),
    ctx.supabase
      .from("items")
      .select("id, name, cost, status")
      .eq("purchase_id", id)
      .order("created_at"),
  ]);
  if (error) return <DataErrorNotice error={error} />;
  if (!purchase) notFound();
  const receiptUrl = await signedReceiptUrl(ctx.supabase, purchase.receipt_path);
  const itemsTotal = (items ?? []).reduce((sum, i) => sum + toCents(i.cost), 0);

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

      <section className="mt-8" aria-labelledby="items-heading">
        <div className="mb-2 flex items-end justify-between">
          <div>
            <h2 id="items-heading" className="font-semibold">
              Items from this purchase
            </h2>
            {items?.length ? (
              <p className="num text-[13px] text-muted">
                {ctx.fmt.money(itemsTotal)} of {ctx.fmt.amount(purchase.total_cost)} assigned
              </p>
            ) : null}
          </div>
          <Link
            href={`/stock/new?purchase=${purchase.id}`}
            className="btn h-9 px-2 text-sm text-accent hover:bg-accent-soft"
          >
            <Plus size={18} aria-hidden /> Add item
          </Link>
        </div>
        {items?.length ? (
          <List>
            {items.map((item) => (
              <ListRow
                key={item.id}
                href={`/stock/${item.id}`}
                title={item.name}
                amount={ctx.fmt.amount(item.cost)}
                badge={
                  <Badge tone={item.status === "sold" ? "accent" : "muted"}>
                    {statusLabel(item.status)}
                  </Badge>
                }
              />
            ))}
          </List>
        ) : (
          <p className="text-sm text-muted">No items added for this purchase.</p>
        )}
      </section>

      <div className="mt-8 border-t border-line pt-5">
        <DeleteButton action={deletePurchase} id={purchase.id} what="purchase" />
        <p className="mt-2 text-[13px] text-muted">
          Deleting a purchase keeps its items in your stock.
        </p>
      </div>
    </>
  );
}
