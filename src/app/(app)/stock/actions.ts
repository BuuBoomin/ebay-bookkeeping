"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { EDITABLE_ITEM_STATUSES } from "@/lib/constants";
import { FormReader, friendlyError, isUuid, type FormState } from "@/lib/form";
import { getSession } from "@/lib/session";

export async function saveItem(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await getSession();
  const f = new FormReader(formData);

  const id = f.id("id");
  const values: {
    name: string;
    cost: number;
    purchase_id: string | null;
    notes: string;
    status?: (typeof EDITABLE_ITEM_STATUSES)[number];
  } = {
    name: f.text("name", { required: "Give the item a name.", max: 200 }),
    cost: f.money("cost"),
    purchase_id: f.id("purchase_id"),
    notes: f.text("notes", { max: 2000 }),
  };
  // Sold items keep their status: it changes when the sale is deleted.
  if (formData.has("status")) {
    values.status = f.choice("status", EDITABLE_ITEM_STATUSES, "in_stock");
  }
  if (!f.ok) return { fieldErrors: f.errors };

  const { error } = id
    ? await supabase.from("items").update(values).eq("id", id)
    : await supabase.from("items").insert(values);
  if (error) return { error: friendlyError(error) };

  revalidatePath("/", "layout");
  redirect(values.purchase_id && !id ? `/purchases/${values.purchase_id}` : "/stock");
}

export async function deleteItem(formData: FormData) {
  const { supabase } = await getSession();
  const id = formData.get("id");
  if (isUuid(id)) {
    await supabase.from("items").delete().eq("id", id);
    revalidatePath("/", "layout");
  }
  redirect("/stock");
}
