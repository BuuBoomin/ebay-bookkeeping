import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/database.types";
import { supabaseConfig } from "./env";

/** Supabase client for use in the browser (client components). */
export function createClient() {
  const { url, key } = supabaseConfig();
  return createBrowserClient<Database>(url, key);
}
