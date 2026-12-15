import { headers } from "next/headers";

type HeaderReader = { get(name: string): string | null };

/**
 * The site's public address, e.g. https://ebay-bookkeeping.vercel.app, as
 * the visitor (or eBay) reached it. Vercel passes the original host and
 * protocol on in x-forwarded-* headers.
 */
export function originFromHeaders(h: HeaderReader, fallback = "http://localhost:3000"): string {
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim();
  if (!host) return fallback;
  const forwarded = (h.get("x-forwarded-proto") ?? "").split(",")[0].trim();
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const proto = forwarded || (local ? "http" : "https");
  return `${proto}://${host}`;
}

export async function siteOrigin(): Promise<string> {
  return originFromHeaders(await headers());
}
