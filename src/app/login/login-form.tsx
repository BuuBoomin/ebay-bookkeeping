"use client";

import { useActionState, useEffect, useState } from "react";
import { FormError, SubmitButton, TextField } from "@/components/form-fields";
import { clearAssistantStorage } from "@/lib/assistant/deal-store";
import { signIn, signUp, type LoginState } from "./actions";

export function LoginForm() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [inState, inAction] = useActionState<LoginState, FormData>(signIn, null);
  const [upState, upAction] = useActionState<LoginState, FormData>(signUp, null);
  const state = mode === "in" ? inState : upState;

  // Signing out lands here: forget any deal or questions from the last session.
  useEffect(() => clearAssistantStorage(), []);

  return (
    <div className="card p-5 sm:p-6">
      <div role="tablist" className="mb-5 grid grid-cols-2 rounded-xl bg-surface-2 p-1 text-sm">
        {(
          [
            ["in", "Sign in"],
            ["up", "Create account"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={mode === key}
            onClick={() => setMode(key)}
            className={`h-9 rounded-lg font-medium transition-colors ${
              mode === key ? "bg-surface text-fg shadow-sm" : "text-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {state?.message ? (
        <p role="status" className="rounded-xl bg-accent-soft px-4 py-3 text-sm text-accent-strong">
          {state.message}
        </p>
      ) : (
        <form action={mode === "in" ? inAction : upAction} className="space-y-4" key={mode}>
          <FormError state={state} />
          <TextField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            required
            state={state}
          />
          <TextField
            label="Password"
            name="password"
            type="password"
            autoComplete={mode === "in" ? "current-password" : "new-password"}
            minLength={8}
            required
            state={state}
            hint={mode === "up" ? "At least 8 characters." : undefined}
          />
          <div className="pt-1 [&>button]:w-full">
            <SubmitButton>{mode === "in" ? "Sign in" : "Create account"}</SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
