import { normalizeSupabaseKey } from "./normalize";

// The Supabase secret key lets the site read and write everyone's data
// without anyone signed in, for the background eBay check. It lives only in
// Vercel (never NEXT_PUBLIC_), like the eBay Cert ID.

export const SECRET_KEY_VARIABLE = "SUPABASE_SECRET_KEY";

type Env = Record<string, string | undefined>;

export type SecretKeySettings = {
  /** The usable key, or null. */
  key: string | null;
  /** What's wrong with what was entered, if anything. */
  problem: string | null;
};

function jwtRole(value: string): string | null {
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { role?: unknown };
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

export function readSecretKey(env: Env = process.env): SecretKeySettings {
  // Read by name so a NEXT_PUBLIC_ value is never copied into the site's code.
  const exposed = ["NEXT_PUBLIC_SUPABASE_SECRET_KEY", "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY"].find(
    (name) => env[name],
  );
  if (exposed) {
    return {
      key: null,
      problem: `The secret key is in ${exposed}, and NEXT_PUBLIC_ settings become part of the site's public code. In Vercel, delete it, add it again as ${SECRET_KEY_VARIABLE}, then redeploy. To be safe, also make a new secret key in Supabase and delete the old one.`,
    };
  }

  const name = env.SUPABASE_SECRET_KEY ? "SUPABASE_SECRET_KEY" : "SUPABASE_SERVICE_ROLE_KEY";
  const value = normalizeSupabaseKey(env[name]);
  if (!value) return { key: null, problem: null };

  if (value.startsWith("sb_secret_")) return { key: value, problem: null };
  if (value.startsWith("sb_publishable_")) {
    return {
      key: null,
      problem: `${name} is the publishable key. Use a secret key instead: in Supabase, Project Settings → API Keys, under Secret keys (it starts sb_secret_).`,
    };
  }
  const role = jwtRole(value);
  if (role === "service_role") return { key: value, problem: null };
  if (role === "anon") {
    return {
      key: null,
      problem: `${name} is the anon key. Use a secret key instead: in Supabase, Project Settings → API Keys, under Secret keys (it starts sb_secret_).`,
    };
  }
  return {
    key: null,
    problem: `${name} doesn't look like a Supabase secret key. Copy it again from Supabase: Project Settings → API Keys, under Secret keys (it starts sb_secret_).`,
  };
}
