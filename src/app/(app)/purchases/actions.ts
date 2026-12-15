"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FormReader, friendlyError, isUuid, type FormState } from "@/lib/form";
import { fromCents, parseMoneyInput } from "@/lib/money";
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

  // Items typed in when adding a new purchase.
  const costs = formData.getAll("item_cost").map(String);
  const items = formData
    .getAll("item_name")
    .map((name, i) => ({ name: String(name).trim().slice(0, 200), cents: parseMoneyInput(costs[i] ?? "") }))
    .filter((item) => item.name);
  if (items.some((item) => item.cents === null || item.cents < 0)) {
    f.errors.items = "Check the item costs: use amounts like 12.50.";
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
    const { data: created, error } = await supabase
      .from("purchases")
      .insert(values)
      .select("id")
      .single();
    if (error) return { error: friendlyError(error) };

    if (items.length) {
      const { error: itemsError } = await supabase.from("items").insert(
        items.map((item) => ({
          purchase_id: created.id,
          name: item.name,
          cost: fromCents(item.cents ?? 0),
        })),
      );
      if (itemsError) {
        // Don't leave a half-saved purchase behind.
        await supabase.from("purchases").delete().eq("id", created.id);
        return { error: friendlyError(itemsError) };
      }
    }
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
    if (!error) await removeReceipt(supabase, old?.receipt_path);
    revalidatePath("/", "layout");
  }
  redirect("/purchases");
}
