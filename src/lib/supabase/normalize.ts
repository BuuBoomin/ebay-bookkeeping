// Fixes common copy-and-paste slips in the Supabase settings. Kept free of
// server-only code because the browser uses it too.

function stripQuotes(value: string): string {
  const v = value.trim();
  const quoted = /^(["'`]).*\1$/.test(v) || /^[“‘].*[”’]$/.test(v);
  return quoted ? v.slice(1, -1).trim() : v;
}

export function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

/** Project id from a dashboard address like supabase.com/dashboard/project/<id>/... */
function projectRefFromDashboard(url: URL): string | null {
  if (!/(^|\.)supabase\.com$/.test(url.hostname)) return null;
  return url.pathname.match(/\/project\/([a-z0-9]{20})(\/|$)/)?.[1] ?? null;
}

/**
 * The URL the site should use, or "" if the setting can't be used at all.
 * Fixes: spaces and quotes, http instead of https, paths like /rest/v1 on
 * the end, and a dashboard address pasted instead of the project URL.
 */
export function normalizeSupabaseUrl(raw: string | undefined): string {
  if (!raw) return "";
  const value = stripQuotes(raw);
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return "";
  }
  const ref = projectRefFromDashboard(url);
  if (ref) return `https://${ref}.supabase.co`;
  if (url.hostname.endsWith(".supabase.co")) return `https://${url.hostname}`;
  if (isLocalHost(url.hostname)) return url.origin;
  // A custom domain: keep it, minus a trailing slash.
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}

export function normalizeSupabaseKey(raw: string | undefined): string {
  return raw ? stripQuotes(raw) : "";
}

