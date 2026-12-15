"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CHANNEL_KEYS } from "@/lib/constants";
import { FormReader, friendlyError, isUuid, type FormState } from "@/lib/form";
import { getSession } from "@/lib/session";

const EBAY_ITEM_ID = /^[0-9]{1,20}$/;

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

  // What the sale was before, to keep eBay's links and tell a typed cost from the listing's.
  const { data: before, error: beforeError } = id
    ? await supabase
        .from("sales")
        .select("ebay_order_id, ebay_item_id, cost_source, quantity")
        .eq("id", id)
        .maybeSingle()
    : { data: null, error: null };
  // 42703: the database doesn't have listing costs yet, so save as before.
  if (beforeError && beforeError.code !== "42703") return { error: friendlyError(beforeError) };
  if (beforeError) {
    if (!f.ok) return { fieldErrors: f.errors };
    const { error } = id
      ? await supabase.from("sales").update(values).eq("id", id)
      : await supabase.from("sales").insert(values);
    if (error) return { error: friendlyError(error) };
    revalidatePath("/", "layout");
    redirect("/sales");
  }

  const imported = Boolean(before?.ebay_order_id);
  const picked = f.raw("listing_item_id");
  const ebayItemId = imported ? before!.ebay_item_id : !itemId && EBAY_ITEM_ID.test(picked) ? picked : null;
  let quantity = imported ? before!.quantity : null;
  if (!imported && ebayItemId) {
    quantity = Number(f.raw("quantity") || "1");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10_000) {
      f.errors.quantity = "Enter how many, 1 or more.";
    }
  }
  if (!f.ok) return { fieldErrors: f.errors };

  const fromListing = Boolean(ebayItemId) && !itemId && formData.get("cost_from_listing") === "1";
  const { cost_of_goods, ...rest } = values;
  const row: Omit<typeof values, "cost_of_goods"> & {
    cost_of_goods?: number;
    cost_source: string | null;
    listing_cost_id?: null;
    ebay_item_id?: string | null;
    quantity?: number | null;
  } = { ...rest, cost_source: null };
  if (itemId) {
    Object.assign(row, { cost_of_goods, cost_source: "item", listing_cost_id: null });
  } else if (fromListing) {
    // The listing's cost fills in below. One already worked out for this listing stays.
    const same = before?.cost_source === "listing" && before.ebay_item_id === ebayItemId && before.quantity === quantity;
    Object.assign(row, same ? { cost_source: "listing" } : { cost_of_goods: 0, cost_source: null, listing_cost_id: null });
  } else {
    // Typed in: eBay syncs and listing costs leave it alone.
    Object.assign(row, {
      cost_of_goods,
      cost_source: ebayItemId || cost_of_goods > 0 ? "manual" : null,
      listing_cost_id: null,
    });
  }
  if (!imported) Object.assign(row, { ebay_item_id: ebayItemId, quantity });

  const { error } = id
    ? await supabase.from("sales").update(row).eq("id", id)
    : await supabase.from("sales").insert({ ...row, cost_of_goods: row.cost_of_goods ?? 0 });
  if (error) return { error: friendlyError(error) };

  // Work out listing costs again for the listing this sale is on now, and the one it left.
  const items = [...new Set([ebayItemId, before?.ebay_item_id].filter((x): x is string => Boolean(x)))];
  await applyListingCosts(supabase, items);

  revalidatePath("/", "layout");
  redirect("/sales");
}

type Supabase = Awaited<ReturnType<typeof getSession>>["supabase"];

/** Shares each listing's purchase cost across its sales. Sales still save if this can't run. */
async function applyListingCosts(supabase: Supabase, items: string[]) {
  if (!items.length) return;
  const { error } = await supabase.rpc("ebay_apply_listing_costs", { p_item_ids: items });
  if (error) console.error("Couldn't apply listing costs", error.message);
}

export async function deleteSale(formData: FormData) {
  const { supabase } = await getSession();
  const id = formData.get("id");
  if (isUuid(id)) {
    const { data: sale } = await supabase.from("sales").select("ebay_item_id").eq("id", id).maybeSingle();
    await supabase.from("sales").delete().eq("id", id);
    // The units it used go back, so later sales of the same listing take them.
    if (sale?.ebay_item_id) await applyListingCosts(supabase, [sale.ebay_item_id]);
    revalidatePath("/", "layout");
  }
  redirect("/sales");
}
