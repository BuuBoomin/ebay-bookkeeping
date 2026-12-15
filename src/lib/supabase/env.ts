import { normalizeSupabaseKey, normalizeSupabaseUrl } from "./normalize";

// NEXT_PUBLIC_ settings are copied into the site when it's built, so each
// name has to be written out in full here. The project URL and publishable
// key are safe to expose: row level security decides what each user sees.

/** The settings exactly as they were entered in Vercel (or .env.local). */
export const RAW_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const RAW_SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Which variable the key came from, for the setup check. */
export const KEY_VARIABLE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  ? "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"
  : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY
    ? "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY"
    : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      ? "NEXT_PUBLIC_SUPABASE_ANON_KEY"
      : "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";

/** The settings the site actually uses, with copy-and-paste slips fixed. */
export const SUPABASE_URL = normalizeSupabaseUrl(RAW_SUPABASE_URL);
export const SUPABASE_PUBLISHABLE_KEY = normalizeSupabaseKey(RAW_SUPABASE_KEY);

export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

export function supabaseConfig() {
  if (!supabaseConfigured) {
    throw new Error(
      "The Supabase settings are missing or unreadable. Open /setup-check on this site to see what to fix.",
    );
  }
  return { url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY };
}
