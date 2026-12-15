import { randomBytes } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { ebayConfig } from "@/lib/ebay/config";
import { authorizeUrl } from "@/lib/ebay/oauth";
import { getSession } from "@/lib/session";
import { originFromHeaders } from "@/lib/site-url";

const STATE_COOKIE = "ebay_connect_state";

// Sends you to eBay to sign in and agree to let this site read your orders,
// listings and postage label payments.
export async function GET(request: NextRequest) {
  await getSession();
  const origin = originFromHeaders(request.headers);
  const config = ebayConfig();
  if (!config) return NextResponse.redirect(`${origin}/settings/ebay`);

  // A random value eBay hands back, so the return trip can't be forged.
  const state = randomBytes(24).toString("base64url");
  const response = NextResponse.redirect(authorizeUrl(config, state));
  response.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: origin.startsWith("https:"),
    sameSite: "lax",
    path: "/marketplace",
    maxAge: 15 * 60,
  });
  return response;
}
