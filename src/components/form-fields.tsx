"use client";

import type { ComponentProps, ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/form";

type FieldProps = {
  label: string;
  name: string;
  state: FormState;
  hint?: ReactNode;
  className?: string;
};

function FieldShell({
  label,
  name,
  state,
  hint,
  className,
  children,
}: FieldProps & { children: ReactNode }) {
  const error = state?.fieldErrors?.[name];
  return (
    <div className={className}>
      <label htmlFor={name} className="label">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${name}-error`} className="mt-1 text-sm text-negative">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-[13px] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

function errorProps(state: FormState, name: string) {
  const error = state?.fieldErrors?.[name];
  return error ? { "aria-invalid": true, "aria-describedby": `${name}-error` } : {};
}

export function TextField({
  label,
  name,
  state,
  hint,
  className,
  ...input
}: FieldProps & Omit<ComponentProps<"input">, "name">) {
  return (
    <FieldShell label={label} name={name} state={state} hint={hint} className={className}>
      <input id={name} name={name} className="input" {...errorProps(state, name)} {...input} />
    </FieldShell>
  );
}

export function MoneyField({
  label,
  name,
  state,
  hint,
  className,
  symbol,
  ...input
}: FieldProps & { symbol: string } & Omit<ComponentProps<"input">, "name">) {
  return (
    <FieldShell label={label} name={name} state={state} hint={hint} className={className}>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
          {symbol}
        </span>
        <input
          id={name}
          name={name}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          className="input num"
          style={{ paddingLeft: `${0.75 + symbol.length * 0.55 + 0.35}rem` }}
          {...errorProps(state, name)}
          {...input}
        />
      </div>
    </FieldShell>
  );
}

export function SelectField({
  label,
  name,
  state,
  hint,
  className,
  children,
  ...select
}: FieldProps & Omit<ComponentProps<"select">, "name">) {
  return (
    <FieldShell label={label} name={name} state={state} hint={hint} className={className}>
      <select id={name} name={name} className="input" {...errorProps(state, name)} {...select}>
        {children}
      </select>
    </FieldShell>
  );
}

export function NotesField({ state, defaultValue }: { state: FormState; defaultValue?: string }) {
  return (
    <FieldShell label="Notes" name="notes" state={state}>
      <textarea
        id="notes"
        name="notes"
        rows={3}
        className="input"
        defaultValue={defaultValue}
        {...errorProps(state, "notes")}
      />
    </FieldShell>
  );
}

export function FormError({ state }: { state: FormState }) {
  if (!state?.error && !state?.fieldErrors) return null;
  return (
    <div role="alert" className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning-fg">
      {state.error ?? "Please fix the highlighted fields."}
    </div>
  );
}

export function SubmitButton({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primary w-full sm:w-auto sm:min-w-32" disabled={pending}>
      {pending ? "Saving…" : children}
    </button>
  );
}

/** A small form that asks before deleting. */
export function DeleteButton({
  action,
  id,
  what,
}: {
  action: (formData: FormData) => Promise<void>;
  id: string;
  what: string;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Delete this ${what}? This can't be undone.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <DeleteSubmit />
    </form>
  );
}

function DeleteSubmit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-danger w-full sm:w-auto" disabled={pending}>
      {pending ? "Deleting…" : "Delete"}
    </button>
  );
}
