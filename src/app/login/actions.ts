"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { FormState } from "@/lib/form";
import { createClient } from "@/lib/supabase/server";

export type LoginState = (NonNullable<FormState> & { message?: string }) | null;

function readCredentials(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const fieldErrors: Record<string, string> = {};
  if (!/^\S+@\S+\.\S+$/.test(email)) fieldErrors.email = "Enter your email address.";
  if (password.length < 8) fieldErrors.password = "Use at least 8 characters.";
  return { email, password, fieldErrors };
}

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const { email, password, fieldErrors } = readCredentials(formData);
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return {
      error:
        error.code === "email_not_confirmed"
          ? "Confirm your email first: open the link we sent you."
          : "That email and password don't match.",
    };
  }
  redirect("/");
}

export async function signUp(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const { email, password, fieldErrors } = readCredentials(formData);
  if (Object.keys(fieldErrors).length) return { fieldErrors };

  const origin = (await headers()).get("origin") ?? "";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) {
    return {
      error:
        error.code === "signup_disabled"
          ? "New accounts are turned off for this site."
          : error.code === "weak_password"
            ? "Pick a stronger password."
            : "Couldn't create the account. If you already have one, sign in instead.",
    };
  }
  if (data.session) redirect("/");
  return { message: "Check your email and open the link to finish creating your account." };
}
