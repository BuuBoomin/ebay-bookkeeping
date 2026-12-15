import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink, LoadingForm, PageHeader } from "@/components/ui";
import { currencySymbol } from "@/lib/money";
import { getContext } from "@/lib/session";
import { ExpenseForm } from "../expense-form";

export const metadata: Metadata = { title: "New expense" };

export default function NewExpensePage() {
  return (
    <>
      <BackLink href="/expenses" label="Expenses" />
      <PageHeader title="Add an expense" />
      <Suspense fallback={<LoadingForm />}>
        <NewExpense />
      </Suspense>
    </>
  );
}

async function NewExpense() {
  const ctx = await getContext();
  return (
    <ExpenseForm
      userId={ctx.userId}
      receiptUrl={null}
      symbol={currencySymbol(ctx.currency)}
      expense={{
        spent_on: ctx.today,
        category: "Postage & packaging",
        description: "",
        amount: 0,
        notes: "",
        receipt_path: null,
      }}
    />
  );
}
