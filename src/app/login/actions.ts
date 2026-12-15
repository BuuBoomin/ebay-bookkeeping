"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authErrorMessage } from "@/lib/auth-errors";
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
    console.error("Sign-in failed:", error.name, error.code, error.status, error.message);
    return { error: authErrorMessage(error, "sign-in") };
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
    console.error("Sign-up failed:", error.name, error.code, error.status, error.message);
    return { error: authErrorMessage(error, "sign-up") };
  }
  if (data.session) redirect("/");
  return { message: "Check your email and open the link to finish creating your account." };
}
