"use client";

import { useActionState, useState } from "react";
import {
  FormError,
  MoneyField,
  NotesField,
  SubmitButton,
  TextField,
} from "@/components/form-fields";
import { ReceiptInput } from "@/components/receipt-input";
import type { FormState } from "@/lib/form";
import { centsToInput, toCents } from "@/lib/money";
import { savePurchase } from "./actions";

export type PurchaseFormValues = {
  id?: string;
  purchased_on: string;
  source: string;
  description: string;
  total_cost: number;
  notes: string;
  receipt_path: string | null;
};

export function PurchaseForm({
  purchase,
  userId,
  receiptUrl,
  symbol,
}: {
  purchase: PurchaseFormValues;
  userId: string;
  receiptUrl: string | null;
  currency: string;
  symbol: string;
}) {
  const [state, action] = useActionState<FormState, FormData>(savePurchase, null);
  const [total, setTotal] = useState(centsToInput(toCents(purchase.total_cost)));
  // One id per new purchase, so a second tap on Save can't add it twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const isNew = !purchase.id;

  return (
    <form action={action} className="space-y-5">
      {purchase.id ? (
        <input type="hidden" name="id" value={purchase.id} />
      ) : (
        <input type="hidden" name="request_id" value={requestId} />
      )}
      <FormError state={state} />

      <TextField
        label="What you bought"
        name="description"
        state={state}
        defaultValue={purchase.description}
        placeholder="e.g. Box of vintage glassware"
        maxLength={300}
      />
      <TextField
        label="Where"
        name="source"
        state={state}
        defaultValue={purchase.source}
        placeholder="e.g. Saturday market, garage sale"
        maxLength={200}
      />
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Date"
          name="purchased_on"
          type="date"
          state={state}
          defaultValue={purchase.purchased_on}
          required
        />
        <MoneyField
          label="Total paid"
          name="total_cost"
          symbol={symbol}
          state={state}
          value={total}
          onChange={(e) => setTotal(e.target.value)}
          required
        />
      </div>

      <ReceiptInput
        userId={userId}
        initialPath={purchase.receipt_path}
        initialUrl={receiptUrl}
        error={state?.fieldErrors?.receipt_path}
      />

      <NotesField state={state} defaultValue={purchase.notes} />

      {isNew ? (
        <p className="text-[13px] text-muted">
          Once it&rsquo;s listed on eBay, open Listings and tap Add cost on the listing to link
          this purchase to it.
        </p>
      ) : null}

      <SubmitButton>{isNew ? "Save purchase" : "Save changes"}</SubmitButton>
    </form>
  );
}
