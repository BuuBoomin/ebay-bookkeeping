"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CURRENCIES } from "@/lib/money";
import { FormReader, type FormState } from "@/lib/form";
import { getSession } from "@/lib/session";

export type SettingsState = (NonNullable<FormState> & { saved?: boolean }) | null;

const CODES = CURRENCIES.map((c) => c.code);
const MONTHS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"] as const;

export async function saveSettings(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const { supabase, userId } = await getSession();
  const f = new FormReader(formData);
  const values = {
    user_id: userId,
    currency: f.choice("currency", CODES, "USD"),
    tax_year_start_month: Number(f.choice("tax_year_start_month", MONTHS, "1")),
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from("settings").upsert(values);
  if (error) return { error: "Couldn't save your settings. Please try again." };
  revalidatePath("/", "layout");
  return { saved: true };
}

export async function signOut() {
  const { supabase } = await getSession();
  await supabase.auth.signOut();
  redirect("/login");
}
