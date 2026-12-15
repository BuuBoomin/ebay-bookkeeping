"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  FormError,
  MoneyField,
  NotesField,
  SelectField,
  SubmitButton,
  TextField,
} from "@/components/form-fields";
import { EDITABLE_ITEM_STATUSES, statusLabel } from "@/lib/constants";
import type { FormState } from "@/lib/form";
import { centsToInput, toCents } from "@/lib/money";
import { saveItem } from "./actions";

export type ItemFormValues = {
  id?: string;
  name: string;
  cost: number;
  status: string;
  purchase_id: string | null;
  notes: string;
};

export type PurchaseOption = { id: string; label: string };

export function ItemForm({
  item,
  purchases,
  saleId,
  symbol,
}: {
  item: ItemFormValues;
  purchases: PurchaseOption[];
  saleId: string | null;
  symbol: string;
}) {
  const [state, action] = useActionState<FormState, FormData>(saveItem, null);
  const sold = item.status === "sold";

  return (
    <form action={action} className="space-y-5">
      {item.id ? <input type="hidden" name="id" value={item.id} /> : null}
      <FormError state={state} />

      <TextField
        label="Item"
        name="name"
        state={state}
        defaultValue={item.name}
        placeholder="e.g. Pyrex mixing bowl"
        maxLength={200}
        required
      />

      <div className="grid grid-cols-2 gap-3">
        <MoneyField
          label="What it cost you"
          name="cost"
          symbol={symbol}
          state={state}
          defaultValue={centsToInput(toCents(item.cost))}
        />
        {sold ? (
          <div>
            <span className="label">Status</span>
            <p className="flex h-11 items-center rounded-xl bg-surface-2 px-3 text-muted">Sold</p>
            {saleId ? (
              <Link href={`/sales/${saleId}`} className="mt-1 inline-block text-[13px] text-accent">
                View the sale
              </Link>
            ) : null}
          </div>
        ) : (
          <SelectField label="Status" name="status" state={state} defaultValue={item.status}>
            {EDITABLE_ITEM_STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </SelectField>
        )}
      </div>

      <SelectField
        label="Bought in"
        name="purchase_id"
        state={state}
        defaultValue={item.purchase_id ?? ""}
        hint="The purchase this came from, if you recorded it."
      >
        <option value="">Not linked to a purchase</option>
        {purchases.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </SelectField>

      <NotesField state={state} defaultValue={item.notes} />

      <SubmitButton>{item.id ? "Save changes" : "Save item"}</SubmitButton>
    </form>
  );
}
