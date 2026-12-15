"use client";

import { useActionState } from "react";
import { FormError, SelectField, SubmitButton } from "@/components/form-fields";
import { CURRENCIES } from "@/lib/money";
import { monthName } from "@/lib/periods";
import { saveSettings, type SettingsState } from "./actions";

export function SettingsForm({
  currency,
  taxYearStartMonth,
  submitLabel = "Save",
}: {
  currency: string;
  taxYearStartMonth: number;
  submitLabel?: string;
}) {
  const [state, action] = useActionState<SettingsState, FormData>(saveSettings, null);

  return (
    <form action={action} className="space-y-4">
      <FormError state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Currency" name="currency" state={state} defaultValue={currency}>
          {CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Tax year starts in"
          name="tax_year_start_month"
          state={state}
          defaultValue={String(taxYearStartMonth)}
          hint="Australia: July · UK & NZ: April · US & Canada: January"
        >
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {monthName(i + 1)}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton>{submitLabel}</SubmitButton>
        {state?.saved ? (
          <p role="status" className="text-sm text-positive">
            Saved
          </p>
        ) : null}
      </div>
    </form>
  );
}
