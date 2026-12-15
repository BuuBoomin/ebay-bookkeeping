import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { SUPABASE_URL, supabaseConfigured } from "./env";
import { readSecretKey } from "./secret-key";

export type AdminClient = SupabaseClient<Database>;

/**
 * A Supabase client that isn't anyone in particular and isn't limited by
 * row level security. Only for the background eBay check, which always
 * says which user it's working for. Null without a usable secret key.
 */
export function adminClient(): AdminClient | null {
  const { key } = readSecretKey();
  if (!key || !supabaseConfigured) return null;
  return createClient<Database>(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
