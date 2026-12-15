"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CHANNEL_KEYS } from "@/lib/constants";
import { FormReader, friendlyError, isUuid, type FormState } from "@/lib/form";
import { getSession } from "@/lib/session";

export async function saveSale(_prev: FormState, formData: FormData): Promise<FormState> {
  const { supabase } = await getSession();
  const f = new FormReader(formData);

  const id = f.id("id");
  const itemId = f.id("item_id");
  const values = {
    channel: f.choice("channel", CHANNEL_KEYS, "ebay"),
    title: f.text("title", { required: "Say what you sold.", max: 200 }),
    sold_on: f.date("sold_on"),
    item_id: itemId,
    sale_price: f.money("sale_price", { required: "Enter what it sold for." }),
    shipping_charged: f.money("shipping_charged"),
    fees: f.money("fees"),
    shipping_cost: f.money("shipping_cost"),
    refunded: f.money("refunded"),
    // When a stock item is linked, the database copies its cost instead.
    cost_of_goods: itemId ? 0 : f.money("cost_of_goods"),
    notes: f.text("notes", { max: 2000 }),
  };
  if (!f.ok) return { fieldErrors: f.errors };

  const { error } = id
    ? await supabase.from("sales").update(values).eq("id", id)
    : await supabase.from("sales").insert(values);
  if (error) return { error: friendlyError(error) };

  revalidatePath("/", "layout");
  redirect("/sales");
}

export async function deleteSale(formData: FormData) {
  const { supabase } = await getSession();
  const id = formData.get("id");
  if (isUuid(id)) {
    await supabase.from("sales").delete().eq("id", id);
    revalidatePath("/", "layout");
  }
  redirect("/sales");
}
