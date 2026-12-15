import { APP_SCOPE, EBAY_SCOPES, type EbayConfig } from "./config";

type FetchLike = typeof fetch;

/** Something went wrong getting a token from eBay. */
export class EbayAuthError extends Error {
  constructor(
    message: string,
    /** eBay's error code, e.g. invalid_grant, or http_<status>. */
    readonly code: string,
  ) {
    super(message);
    this.name = "EbayAuthError";
  }
}

export type EbayTokens = {
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string | null;
  refreshTokenExpiresAt: Date | null;
};

// eBay's own client encodes spaces in the scope list as %20, so this does too.
function encode(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
}

/** The eBay page where the seller signs in and agrees to let this site read their orders. */
export function authorizeUrl(config: EbayConfig, state: string): string {
  return `${config.hosts.auth}/oauth2/authorize?${encode({
    client_id: config.clientId,
    redirect_uri: config.ruName,
    response_type: "code",
    scope: EBAY_SCOPES.join(" "),
    state,
  })}`;
}

/** Swap the one-time code eBay sends back for tokens. */
export function exchangeCode(config: EbayConfig, code: string, fetchImpl: FetchLike = fetch) {
  return tokenRequest(
    config,
    { grant_type: "authorization_code", code, redirect_uri: config.ruName },
    fetchImpl,
  );
}

/**
 * Get a fresh access token (they last two hours) with the long-lived refresh
 * token. `scopes` must be ones the seller agreed to: asking for more fails.
 */
export function refreshAccessToken(
  config: EbayConfig,
  refreshToken: string,
  fetchImpl: FetchLike = fetch,
  scopes: string[] = EBAY_SCOPES,
) {
  return tokenRequest(
    config,
    { grant_type: "refresh_token", refresh_token: refreshToken, scope: scopes.join(" ") },
    fetchImpl,
  );
}

/** A token for the site itself rather than a seller, used to make its signing key. */
export function applicationToken(config: EbayConfig, fetchImpl: FetchLike = fetch) {
  return tokenRequest(config, { grant_type: "client_credentials", scope: APP_SCOPE }, fetchImpl);
}

async function tokenRequest(
  config: EbayConfig,
  body: Record<string, string>,
  fetchImpl: FetchLike,
): Promise<EbayTokens> {
  const basic = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
  let res: Response;
  try {
    res = await fetchImpl(`${config.hosts.api}/identity/v1/oauth2/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: encode(body),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new EbayAuthError("Couldn't reach eBay. Try again in a moment.", "network");
  }

  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // Not JSON: handled below.
  }

  const accessToken = typeof json?.access_token === "string" ? json.access_token : null;
  if (!res.ok || !accessToken) {
    const code = typeof json?.error === "string" ? json.error : `http_${res.status}`;
    const description = typeof json?.error_description === "string" ? json.error_description : "";
    throw new EbayAuthError(describeTokenError(code, description, body.grant_type), code);
  }

  const now = Date.now();
  const seconds = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) ? value : fallback;
  const refreshToken = typeof json?.refresh_token === "string" ? json.refresh_token : null;
  return {
    accessToken,
    accessTokenExpiresAt: new Date(now + seconds(json?.expires_in, 7200) * 1000),
    refreshToken,
    refreshTokenExpiresAt: refreshToken
      ? new Date(now + seconds(json?.refresh_token_expires_in, 47_304_000) * 1000)
      : null,
  };
}

export function describeTokenError(code: string, description: string, grantType?: string): string {
  switch (code) {
    case "invalid_client":
      return "eBay didn't accept the site's eBay keys. In Vercel, check that EBAY_CLIENT_ID is the App ID and EBAY_CLIENT_SECRET is the Cert ID, both from the same Production keyset, then redeploy.";
    case "invalid_grant":
      return grantType === "refresh_token"
        ? "eBay needs you to sign in again (access expires after 18 months, or ends if you remove it in your eBay account)."
        : "That eBay sign-in has expired or was already used. Try connecting again.";
    case "invalid_scope":
      return "Your eBay keyset isn't allowed one of the things the site asks for (orders, your username, payments for postage costs, or your listings). Check the keyset's OAuth scopes in the eBay developer portal.";
    case "invalid_request":
      return /redirect/i.test(description)
        ? "eBay didn't recognise EBAY_RU_NAME. Copy the RuName again from the User Tokens page in the eBay developer portal."
        : `eBay turned down the request: “${description || code}”`;
    case "network":
      return "Couldn't reach eBay. Try again in a moment.";
    default:
      return description ? `eBay said: “${description}”` : `eBay sent back an error (${code}).`;
  }
}
