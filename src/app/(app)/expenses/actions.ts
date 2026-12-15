"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { FormReader, friendlyError, isUuid, type FormState } from "@/lib/form";
import { removeReceipt } from "@/lib/receipts";
import { getSession } from "@/lib/session";

export async function saveExpense(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase, userId } = await getSession();
  const f = new FormReader(formData);

  const id = f.id("id");
  const values = {
    spent_on: f.date("spent_on"),
    category: f.choice("category", EXPENSE_CATEGORIES, "Other"),
    description: f.text("description", { max: 300 }),
    amount: f.money("amount", { required: "Enter how much you spent." }),
    notes: f.text("notes", { max: 2000 }),
    receipt_path: f.receiptPath("receipt_path", userId),
  };
  if (!f.ok) return { fieldErrors: f.errors };

  if (id) {
    const { data: old } = await supabase
      .from("expenses")
      .select("receipt_path")
      .eq("id", id)
      .maybeSingle();
    const { error } = await supabase.from("expenses").update(values).eq("id", id);
    if (error) return { error: friendlyError(error) };
    if (old?.receipt_path && old.receipt_path !== values.receipt_path) {
      await removeReceipt(supabase, old.receipt_path);
    }
  } else {
    const { error } = await supabase.from("expenses").insert(values);
    if (error) return { error: friendlyError(error) };
  }

  revalidatePath("/", "layout");
  redirect("/expenses");
}

export async function deleteExpense(formData: FormData) {
  const { supabase } = await getSession();
  const id = formData.get("id");
  if (isUuid(id)) {
    const { data: old } = await supabase
      .from("expenses")
      .select("receipt_path")
      .eq("id", id)
      .maybeSingle();
    const { error } = await supabase.from("expenses").delete().eq("id", id);
    if (!error) await removeReceipt(supabase, old?.receipt_path);
    revalidatePath("/", "layout");
  }
  redirect("/expenses");
}
