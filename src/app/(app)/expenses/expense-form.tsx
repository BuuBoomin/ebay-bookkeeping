"use client";

import { useActionState } from "react";
import {
  FormError,
  MoneyField,
  NotesField,
  SelectField,
  SubmitButton,
  TextField,
} from "@/components/form-fields";
import { ReceiptInput } from "@/components/receipt-input";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import type { FormState } from "@/lib/form";
import { centsToInput, toCents } from "@/lib/money";
import { saveExpense } from "./actions";

export type ExpenseFormValues = {
  id?: string;
  spent_on: string;
  category: string;
  description: string;
  amount: number;
  notes: string;
  receipt_path: string | null;
};

export function ExpenseForm({
  expense,
  userId,
  receiptUrl,
  symbol,
}: {
  expense: ExpenseFormValues;
  userId: string;
  receiptUrl: string | null;
  symbol: string;
}) {
  const [state, action] = useActionState<FormState, FormData>(saveExpense, null);

  return (
    <form action={action} className="space-y-5">
      {expense.id ? <input type="hidden" name="id" value={expense.id} /> : null}
      <FormError state={state} />

      <SelectField label="Category" name="category" state={state} defaultValue={expense.category}>
        {EXPENSE_CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </SelectField>
      <TextField
        label="Description"
        name="description"
        state={state}
        defaultValue={expense.description}
        placeholder="e.g. 50 padded mailers"
        maxLength={300}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Date"
          name="spent_on"
          type="date"
          state={state}
          defaultValue={expense.spent_on}
          required
        />
        <MoneyField
          label="Amount"
          name="amount"
          symbol={symbol}
          state={state}
          defaultValue={centsToInput(toCents(expense.amount))}
          required
        />
      </div>
      <ReceiptInput
        userId={userId}
        initialPath={expense.receipt_path}
        initialUrl={receiptUrl}
        error={state?.fieldErrors?.receipt_path}
      />
      <NotesField state={state} defaultValue={expense.notes} />
      <SubmitButton>{expense.id ? "Save changes" : "Save expense"}</SubmitButton>
    </form>
  );
}
