"use client";

import { Plus, Trash2 } from "lucide-react";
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
import { centsToInput, formatMoney, parseMoneyInput, splitEvenly, toCents } from "@/lib/money";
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

type ItemRow = { key: number; name: string; cost: string };

let nextKey = 1;

export function PurchaseForm({
  purchase,
  userId,
  receiptUrl,
  currency,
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
  const [items, setItems] = useState<ItemRow[]>([]);
  const isNew = !purchase.id;

  const totalCents = parseMoneyInput(total) ?? 0;
  const itemsCents = items.reduce((sum, i) => sum + (parseMoneyInput(i.cost) ?? 0), 0);

  function update(key: number, patch: Partial<ItemRow>) {
    setItems((rows) => rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function splitTotal() {
    const parts = splitEvenly(totalCents, items.length);
    setItems((rows) => rows.map((r, i) => ({ ...r, cost: centsToInput(parts[i]) || "0.00" })));
  }

  return (
    <form action={action} className="space-y-5">
      {purchase.id ? <input type="hidden" name="id" value={purchase.id} /> : null}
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

      {isNew ? (
        <section aria-labelledby="items-heading" className="card p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 id="items-heading" className="font-medium">
                Items to sell
              </h2>
              <p className="text-[13px] text-muted">
                Optional. Add each thing so you can track its profit.
              </p>
            </div>
            {items.length > 1 ? (
              <button
                type="button"
                onClick={splitTotal}
                className="btn btn-secondary h-9 shrink-0 px-3 text-sm"
              >
                Split evenly
              </button>
            ) : null}
          </div>

          {items.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {items.map((item, index) => (
                <li key={item.key} className="flex gap-2">
                  <input
                    name="item_name"
                    aria-label={`Item ${index + 1} name`}
                    className="input min-w-0 flex-1"
                    placeholder="Item name"
                    value={item.name}
                    onChange={(e) => update(item.key, { name: e.target.value })}
                    maxLength={200}
                  />
                  <div className="relative w-28 shrink-0">
                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
                      {symbol}
                    </span>
                    <input
                      name="item_cost"
                      aria-label={`Item ${index + 1} cost`}
                      inputMode="decimal"
                      className="input num pl-8"
                      placeholder="0.00"
                      value={item.cost}
                      onChange={(e) => update(item.key, { cost: e.target.value })}
                    />
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove item ${index + 1}`}
                    onClick={() => setItems((rows) => rows.filter((r) => r.key !== item.key))}
                    className="flex h-11 w-9 shrink-0 items-center justify-center text-muted hover:text-negative"
                  >
                    <Trash2 size={18} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {state?.fieldErrors?.items ? (
            <p className="mt-2 text-sm text-negative">{state.fieldErrors.items}</p>
          ) : null}

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setItems((rows) => [...rows, { key: nextKey++, name: "", cost: "" }])}
              className="btn h-9 px-2 text-sm text-accent hover:bg-accent-soft"
            >
              <Plus size={18} aria-hidden /> Add item
            </button>
            {items.length > 0 ? (
              <p
                className={`num text-[13px] ${itemsCents === totalCents ? "text-muted" : "text-warning-fg"}`}
              >
                {formatMoney(itemsCents, currency)} of {formatMoney(totalCents, currency)}
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      <NotesField state={state} defaultValue={purchase.notes} />

      <SubmitButton>{isNew ? "Save purchase" : "Save changes"}</SubmitButton>
    </form>
  );
}
