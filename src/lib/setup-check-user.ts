import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { type DataError, explainDataError } from "@/lib/data-errors";
import { RUN_SETUP_SCRIPT, type Check } from "@/lib/setup-check";

// The smallest valid PNG: one transparent pixel.
const TEST_IMAGE = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  ),
  (c) => c.charCodeAt(0),
);

/** Checks the database the way the app uses it, as the signed-in user. */
export async function runSignedInChecks(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<Check[]> {
  const [tables, ebay, labels, listings, saleCosts, purchaseLinks, costs, assigned, reports, storage] = await Promise.all([
    supabase.from("sales").select("id, postage_from_ebay").limit(1),
    supabase
      .from("ebay_connections")
      .select("user_id, scopes, signing_jwe, listings_synced_at, listings_next_page")
      .limit(1),
    supabase.from("ebay_postage_labels").select("label_key").limit(1),
    supabase.from("ebay_listings").select("item_id").limit(1),
    // What you paid for each eBay listing, and how it follows the item into its sales.
    supabase.from("sales").select("id, quantity, cost_source, listing_cost_id").limit(1),
    supabase.from("purchases").select("id, ebay_item_id, client_request_id").limit(1),
    supabase.from("ebay_listing_cost_status").select("id, units_left, cents_left").limit(1),
    supabase.from("purchase_assignments").select("purchase_id, to_listings").limit(1),
    supabase.rpc("period_summary").single(),
    checkReceiptStorage(supabase, userId),
  ]);
  return [
    databaseCheck(
      "Your data tables",
      "Some of the tables (or newer parts of them) that hold your records are missing.",
      tables.error ?? ebay.error ?? labels.error ?? listings.error,
    ),
    databaseCheck(
      "Listing costs",
      "The newer parts that link what you paid to your eBay listings are missing.",
      saleCosts.error ?? purchaseLinks.error ?? costs.error ?? assigned.error,
    ),
    databaseCheck("Reports", "The overview reports are missing.", reports.error),
    storage,
  ];
}

function databaseCheck(title: string, missing: string, error: DataError | null): Check {
  if (!error) return { title, status: "ok", detail: "Working." };
  const explained = explainDataError(error);
  switch (explained.kind) {
    case "missing":
      return { title, status: "fail", detail: `${missing} ${RUN_SETUP_SCRIPT}` };
    case "blocked":
      return {
        title,
        status: "fail",
        detail: `The database isn't letting signed-in users use them. ${RUN_SETUP_SCRIPT}`,
      };
    default:
      return {
        title,
        status: "warn",
        detail: `${explained.title}. ${explained.body} Supabase said: “${error.message}”`,
      };
  }
}

/**
 * Uploads a tiny test image to the person's receipts folder and deletes it
 * again. That proves the bucket exists and they're allowed to add and remove
 * receipts, which listing the folder doesn't (it works for a missing bucket).
 */
async function checkReceiptStorage(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<Check> {
  const title = "Receipt storage";
  const bucket = supabase.storage.from("receipts");
  const path = `${userId}/setup-check-${Date.now()}.png`;
  const upload = await bucket.upload(path, TEST_IMAGE, { contentType: "image/png" });
  if (upload.error) {
    const message = upload.error.message;
    if (/bucket not found/i.test(message)) {
      return { title, status: "fail", detail: `The private “receipts” storage bucket is missing. ${RUN_SETUP_SCRIPT}` };
    }
    if (/row-level security|unauthorized|not allowed|permission/i.test(message)) {
      return { title, status: "fail", detail: `Supabase isn't letting you upload receipts. ${RUN_SETUP_SCRIPT}` };
    }
    if (/mime|type|size/i.test(message)) {
      return { title, status: "fail", detail: `The “receipts” bucket has the wrong settings. ${RUN_SETUP_SCRIPT}` };
    }
    return { title, status: "warn", detail: `Couldn't test receipt uploads. Supabase said: “${message}”` };
  }
  const removed = await bucket.remove([path]);
  if (removed.error || removed.data.length === 0) {
    return {
      title,
      status: "fail",
      detail: `Uploading works, but Supabase isn't letting you delete receipts. ${RUN_SETUP_SCRIPT}`,
    };
  }
  return { title, status: "ok", detail: "Working: a test upload went in and was deleted again." };
}
