import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";

type Client = SupabaseClient<Database>;

/** A link to a private receipt that works for an hour. */
export async function signedReceiptUrl(supabase: Client, path: string | null) {
  if (!path) return null;
  const { data } = await supabase.storage.from("receipts").createSignedUrl(path, 60 * 60);
  return data?.signedUrl ?? null;
}

/** Delete a receipt file that is no longer attached to anything. */
export async function removeReceipt(supabase: Client, path: string | null | undefined) {
  if (path) await supabase.storage.from("receipts").remove([path]);
}
