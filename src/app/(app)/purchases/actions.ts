"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FormReader, friendlyError, isUuid, type FormState } from "@/lib/form";
import { removeReceipt } from "@/lib/receipts";
import { getSession } from "@/lib/session";

export async function savePurchase(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase, userId } = await getSession();
  const f = new FormReader(formData);

  const id = f.id("id");
  const values = {
    purchased_on: f.date("purchased_on"),
    source: f.text("source", { max: 200 }),
    description: f.text("description", { max: 300 }),
    total_cost: f.money("total_cost", { required: "Enter what you paid." }),
    notes: f.text("notes", { max: 2000 }),
    receipt_path: f.receiptPath("receipt_path", userId),
  };
  if (!values.source && !values.description) {
    f.errors.description = "Say what you bought or where.";
  }

  if (!f.ok) return { fieldErrors: f.errors };

  if (id) {
    const { data: old } = await supabase
      .from("purchases")
      .select("receipt_path")
      .eq("id", id)
      .maybeSingle();
    const { error } = await supabase.from("purchases").update(values).eq("id", id);
    if (error) return { error: friendlyError(error) };
    if (old?.receipt_path && old.receipt_path !== values.receipt_path) {
      await removeReceipt(supabase, old.receipt_path);
    }
  } else {
    const requestId = formData.get("request_id");
    let { error } = await supabase
      .from("purchases")
      .insert({ ...values, client_request_id: isUuid(requestId) ? requestId : null });
    // PGRST204: the database is from before listing costs, so save it the old way.
    if (error?.code === "PGRST204") ({ error } = await supabase.from("purchases").insert(values));
    // 23505: this exact form was already saved (a second tap on Save).
    if (error && error.code !== "23505") return { error: friendlyError(error) };
  }

  revalidatePath("/", "layout");
  redirect("/purchases");
}

export async function deletePurchase(formData: FormData) {
  const { supabase } = await getSession();
  const id = formData.get("id");
  if (isUuid(id)) {
    const { data: old } = await supabase
      .from("purchases")
      .select("receipt_path")
      .eq("id", id)
      .maybeSingle();
    const { error } = await supabase.from("purchases").delete().eq("id", id);
    // 23503: it's linked to an eBay listing, which keeps it.
    if (error?.code === "23503") redirect(`/purchases/${id}?delete=blocked`);
    if (!error) await removeReceipt(supabase, old?.receipt_path);
    revalidatePath("/", "layout");
  }
  redirect("/purchases");
}
