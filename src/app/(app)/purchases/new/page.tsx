import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink, LoadingForm, PageHeader } from "@/components/ui";
import { currencySymbol } from "@/lib/money";
import { getContext } from "@/lib/session";
import { PurchaseForm } from "../purchase-form";

export const metadata: Metadata = { title: "New purchase" };

export default function NewPurchasePage() {
  return (
    <>
      <BackLink href="/purchases" label="Purchases" />
      <PageHeader title="Add a purchase" />
      <Suspense fallback={<LoadingForm />}>
        <NewPurchase />
      </Suspense>
    </>
  );
}

async function NewPurchase() {
  const ctx = await getContext();
  return (
    <PurchaseForm
      userId={ctx.userId}
      receiptUrl={null}
      currency={ctx.currency}
      symbol={currencySymbol(ctx.currency)}
      purchase={{
        purchased_on: ctx.today,
        source: "",
        description: "",
        total_cost: 0,
        notes: "",
        receipt_path: null,
      }}
    />
  );
}
