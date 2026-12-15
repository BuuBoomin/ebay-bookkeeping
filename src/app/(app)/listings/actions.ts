"use server";

import { revalidatePath } from "next/cache";
import { FormReader, friendlyError, isUuid } from "@/lib/form";
import { fromCents, parseMoneyInput } from "@/lib/money";
import { getSession } from "@/lib/session";

export type CostResult = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string> };

const ITEM_ID = /^\d{1,20}$/;

/** An optional amount: blank means "use the usual estimate". */
function optionalMoney(f: FormReader, name: string): number | null {
  const raw = f.raw(name).trim();
  if (!raw) return null;
  const cents = parseMoneyInput(raw);
  if (cents === null || cents < 0) {
    f.errors[name] = "Enter an amount like 12.50, or leave it blank.";
    return null;
  }
  return fromCents(cents);
}

/** Saves what you paid for a listing: a new purchase, or part of one you already have. */
export async function saveListingCost(formData: FormData): Promise<CostResult> {
  const { supabase, userId } = await getSession();
  const f = new FormReader(formData);
  const itemId = f.raw("item_id");
  if (!ITEM_ID.test(itemId)) return { ok: false, error: "That listing couldn't be found." };
  const mode = f.choice("mode", ["new", "link"] as const, "new");
  const requestId = f.raw("request_id");

  const quantity = Number(f.raw("quantity"));
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100_000) {
    f.errors.quantity = "Enter how many, 1 or more.";
  }
  const cost = f.money(mode === "new" ? "total_cost" : "cost", {
    required: mode === "new" ? "Enter what you paid." : "Enter how much of the purchase this listing gets.",
  });

  const payload: Record<string, unknown> = {
    item_id: itemId,
    request_id: isUuid(requestId) ? requestId : null,
    quantity,
    cost,
    replace_manual: f.raw("replace_manual") === "on",
    est_fees: optionalMoney(f, "est_fees"),
    est_postage: optionalMoney(f, "est_postage"),
    est_buyer_postage: optionalMoney(f, "est_buyer_postage"),
    est_packaging: optionalMoney(f, "est_packaging"),
    est_ads: optionalMoney(f, "est_ads"),
  };
  if (mode === "new") {
    payload.new_purchase = {
      purchased_on: f.date("purchased_on"),
      source: f.text("source", { max: 200 }),
      description: f.text("description", { max: 300 }),
      notes: f.text("notes", { max: 2000 }),
      receipt_path: f.receiptPath("receipt_path", userId),
      total_cost: cost,
    };
  } else {
    const purchaseId = f.id("purchase_id");
    if (!purchaseId) f.errors.purchase_id = "Pick a purchase.";
    payload.purchase_id = purchaseId;
  }
  if (!f.ok) return { ok: false, error: "Check the highlighted fields.", fieldErrors: f.errors };

  const { error } = await supabase.rpc("ebay_save_listing_cost", { p: payload as never });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removeListingCost(itemId: string): Promise<CostResult> {
  const { supabase } = await getSession();
  if (!ITEM_ID.test(itemId)) return { ok: false, error: "That listing couldn't be found." };
  const { error } = await supabase.rpc("ebay_remove_listing_cost", { p_item_id: itemId });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Relisted: moves an ended listing's unsold cost to its new listing. */
export async function moveListingCost(fromItemId: string, toItemId: string): Promise<CostResult> {
  const { supabase } = await getSession();
  if (!ITEM_ID.test(fromItemId) || !ITEM_ID.test(toItemId)) {
    return { ok: false, error: "That listing couldn't be found." };
  }
  const { error } = await supabase.rpc("ebay_move_listing_cost", {
    p_from_item: fromItemId,
    p_to_item: toItemId,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true };
}

export type PurchaseChoice = {
  id: string;
  purchased_on: string;
  source: string;
  description: string;
  total: number;
  /** Already given to listings and old stock items. */
  assigned: number;
};

/** Your purchases for linking, newest first, with how much of each is still free. */
export async function findPurchases(query: string): Promise<PurchaseChoice[]> {
  const { supabase } = await getSession();
  const q = query.trim().slice(0, 100).replace(/[\\%_,()]/g, " ");
  let request = supabase
    .from("purchases")
    .select("id, purchased_on, source, description, total_cost")
    .order("purchased_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(30);
  if (q) request = request.or(`description.ilike.%${q}%,source.ilike.%${q}%,notes.ilike.%${q}%`);
  const { data, error } = await request;
  if (error || !data.length) return [];
  const { data: assigned } = await supabase
    .from("purchase_assignments")
    .select("purchase_id, to_listings, to_items")
    .in(
      "purchase_id",
      data.map((p) => p.id),
    );
  const used = new Map((assigned ?? []).map((a) => [a.purchase_id, Number(a.to_listings) + Number(a.to_items)]));
  return data.map((p) => ({
    id: p.id,
    purchased_on: p.purchased_on,
    source: p.source,
    description: p.description,
    total: p.total_cost,
    assigned: used.get(p.id) ?? 0,
  }));
}
