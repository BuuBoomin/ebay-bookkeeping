import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeleteButton } from "@/components/form-fields";
import { BackLink, LoadingForm, PageHeader } from "@/components/ui";
import { isUuid } from "@/lib/form";
import { currencySymbol } from "@/lib/money";
import { signedReceiptUrl } from "@/lib/receipts";
import { getContext } from "@/lib/session";
import { deleteExpense } from "../actions";
import { ExpenseForm } from "../expense-form";
import { DataErrorNotice } from "@/components/data-error-notice";

export const metadata: Metadata = { title: "Expense" };

export default function ExpensePage({ params }: PageProps<"/expenses/[id]">) {
  return (
    <>
      <BackLink href="/expenses" label="Expenses" />
      <Suspense fallback={<LoadingForm />}>
        <EditExpense params={params} />
      </Suspense>
    </>
  );
}

async function EditExpense({ params }: Pick<PageProps<"/expenses/[id]">, "params">) {
  const ctx = await getContext();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { data: expense, error } = await ctx.supabase
    .from("expenses")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) return <DataErrorNotice error={error} />;
  if (!expense) notFound();
  const receiptUrl = await signedReceiptUrl(ctx.supabase, expense.receipt_path);

  return (
    <>
      <PageHeader title="Edit expense" subtitle={ctx.fmt.date(expense.spent_on)} />
      <ExpenseForm
        expense={expense}
        userId={ctx.userId}
        receiptUrl={receiptUrl}
        symbol={currencySymbol(ctx.currency)}
      />
      <div className="mt-8 border-t border-line pt-5">
        <DeleteButton action={deleteExpense} id={expense.id} what="expense" />
      </div>
    </>
  );
}
