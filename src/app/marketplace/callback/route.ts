import { timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { type NextRequest, NextResponse } from "next/server";
import { explainDataError } from "@/lib/data-errors";
import { getEbayUser } from "@/lib/ebay/api";
import { ebayConfig } from "@/lib/ebay/config";
import { type ConnectResult, resultForAuthError } from "@/lib/ebay/connect-results";
import { encryptToken } from "@/lib/ebay/crypto";
import { EbayAuthError, exchangeCode } from "@/lib/ebay/oauth";
import { getSession } from "@/lib/session";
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
  }));

  const { data: existing, error: readError } = await supabase
    .from("ebay_connections")
    .select("ebay_user_id, environment")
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
    ebay_user_id: user.userId,
    ebay_username: user.username,
    refresh_token: encryptToken(tokens.refreshToken, config.clientSecret),
    refresh_token_expires_at: tokens.refreshTokenExpiresAt?.toISOString() ?? null,
    access_token: encryptToken(tokens.accessToken, config.clientSecret),
    access_token_expires_at: tokens.accessTokenExpiresAt.toISOString(),
    connected_at: new Date().toISOString(),
    needs_reconnect: false,
    last_error: null,
    sync_started_at: null,
    ...(sameAccount
      ? {}
      : {
          backfill_from: null,
          backfill_started_at: null,
          backfill_done_through: null,
          synced_through: null,
          last_synced_at: null,
          currency: null,
        }),
  });
  if (error) {
    console.error("Saving the eBay connection failed", error.code, error.message);
    return done(explainDataError(error).kind === "missing" ? "database" : "error");
  }

  revalidatePath("/", "layout");
  return done("connected");
}
