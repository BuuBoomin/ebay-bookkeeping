import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { type NextRequest, NextResponse } from "next/server";
import { explainDataError } from "@/lib/data-errors";
import { getEbayUser } from "@/lib/ebay/api";
import { EBAY_SCOPES, ebayConfig } from "@/lib/ebay/config";
import { type ConnectResult, resultForAuthError } from "@/lib/ebay/connect-results";
import { encryptToken } from "@/lib/ebay/crypto";
import { EbayAuthError, exchangeCode } from "@/lib/ebay/oauth";
import { isValidTimeZone } from "@/lib/periods";
import { getSession, TIMEZONE_COOKIE } from "@/lib/session";
import { originFromHeaders } from "@/lib/site-url";

const STATE_COOKIE = "ebay_connect_state";

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// eBay sends you back here after you agree (or decline) on its page.
export async function GET(request: NextRequest) {
  const { supabase, userId } = await getSession();
  const origin = originFromHeaders(request.headers);
  const done = (result: ConnectResult) => {
    const response = NextResponse.redirect(`${origin}/settings?ebay=${result}#ebay`);
    response.cookies.set(STATE_COOKIE, "", { path: "/marketplace", maxAge: 0 });
    return response;
  };

  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  if (params.has("declined") || params.has("error") || !code) return done("declined");

  const state = params.get("state") ?? "";
  const expected = request.cookies.get(STATE_COOKIE)?.value ?? "";
  if (!state || !expected || !same(state, expected)) return done("expired");

  const config = ebayConfig();
  if (!config) return done("not-configured");

  let tokens;
  try {
    tokens = await exchangeCode(config, code);
  } catch (error) {
    console.error("eBay code exchange failed", error instanceof EbayAuthError ? error.code : error);
    return done(error instanceof EbayAuthError ? resultForAuthError(error.code) : "error");
  }
  if (!tokens.refreshToken) return done("error");

  // The username is only for showing which account is connected.
  const user = await getEbayUser(config, tokens.accessToken).catch(() => ({
    username: null,
    userId: null,
    marketplaceId: null,
  }));

  const { data: existing, error: readError } = await supabase
    .from("ebay_connections")
    .select("ebay_user_id, ebay_username, marketplace_id, environment")
    .eq("user_id", userId)
    .maybeSingle();
  if (readError) {
    return done(explainDataError(readError).kind === "missing" ? "database" : "error");
  }
  // Reconnecting the same eBay account carries on where it left off.
  const sameAccount =
    existing &&
    existing.environment === config.environment &&
    (!user.userId || !existing.ebay_user_id || existing.ebay_user_id === user.userId);

  const { error } = await supabase.from("ebay_connections").upsert({
    user_id: userId,
    environment: config.environment,
    ebay_user_id: user.userId ?? (sameAccount ? existing.ebay_user_id : null),
    ebay_username: user.username ?? (sameAccount ? existing.ebay_username : null),
    marketplace_id: user.marketplaceId ?? (sameAccount ? existing.marketplace_id : null),
    // What the seller just agreed to, so later token refreshes ask for the same.
    scopes: EBAY_SCOPES.join(" "),
    refresh_token: encryptToken(tokens.refreshToken, config.clientSecret),
    refresh_token_expires_at: tokens.refreshTokenExpiresAt?.toISOString() ?? null,
    access_token: encryptToken(tokens.accessToken, config.clientSecret),
    access_token_expires_at: tokens.accessTokenExpiresAt.toISOString(),
    connected_at: new Date().toISOString(),
    needs_reconnect: false,
    last_error: null,
    postage_error: null,
    sync_started_at: null,
    // Check eBay straight away, so anything the new permissions allow comes in.
    last_synced_at: null,
    ...(sameAccount
      ? {}
      : {
          backfill_from: null,
          backfill_started_at: null,
          backfill_done_through: null,
          synced_through: null,
          currency: null,
          postage_synced_through: null,
          // A different seller may not need signed requests.
          sign_finances: false,
        }),
  });
  if (error) {
    console.error("Saving the eBay connection failed", error.code, error.message);
    return done(explainDataError(error).kind === "missing" ? "database" : "error");
  }
  // Copy listings afresh, without another account's. Best effort, so a
  // database set up before listings came in can still connect.
  await supabase
    .from("ebay_connections")
    .update({
      listings_synced_at: null,
      listings_next_page: null,
      listings_pass_started_at: null,
      listings_error: null,
    })
    .eq("user_id", userId);
  if (!sameAccount) await supabase.from("ebay_listings").delete().eq("user_id", userId);
  // For background checks, which date sales in your time zone. Best effort:
  // the site also saves it whenever it checks eBay.
  const timeZone = request.cookies.get(TIMEZONE_COOKIE)?.value ?? "";
  if (isValidTimeZone(timeZone)) {
    await supabase.from("ebay_connections").update({ time_zone: timeZone }).eq("user_id", userId);
  }

  revalidatePath("/", "layout");
  return done("connected");
}
