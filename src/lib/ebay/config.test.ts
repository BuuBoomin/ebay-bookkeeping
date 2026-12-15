import { describe, expect, it } from "vitest";
import { decryptToken, encryptToken } from "./crypto";
import {
  deletionVerificationToken,
  EBAY_SCOPES,
  ebaySettingsSummary,
  grantedScopes,
  hasListingsAccess,
  hasPostageAccess,
  ORIGINAL_SCOPES,
  readEbaySettings,
} from "./config";
import { applicationToken, authorizeUrl, exchangeCode, refreshAccessToken } from "./oauth";

const good = {
  EBAY_CLIENT_ID: "JaneDoe-ResaleLe-PRD-a1b2c3d4e-5f6a7b8c",
  EBAY_CLIENT_SECRET: "PRD-1a2b3c4d5e6f-7a8b-9c0d-1e2f-3a4b",
  EBAY_RU_NAME: "Jane_Doe-JaneDoe-Resale-abcdef",
};

describe("readEbaySettings", () => {
  it("lists what's missing", () => {
    expect(readEbaySettings({})).toMatchObject({
      config: null,
      missing: ["EBAY_CLIENT_ID", "EBAY_CLIENT_SECRET", "EBAY_RU_NAME"],
    });
  });

  it("accepts good settings, trimming slips", () => {
    const { config, problems } = readEbaySettings({ ...good, EBAY_RU_NAME: ` "${good.EBAY_RU_NAME}" ` });
    expect(problems).toEqual([]);
    expect(config).toMatchObject({ ruName: good.EBAY_RU_NAME, environment: "production" });
    expect(config?.hosts.api).toBe("https://api.ebay.com");
  });

  it("spots common mix-ups", () => {
    expect(readEbaySettings({ ...good, EBAY_CLIENT_ID: "JaneDoe-ResaleLe-SBX-a1b2c3d4e-5f6a7b8c" }).problems[0]).toMatch(
      /Sandbox App ID/,
    );
    const url = readEbaySettings({ ...good, EBAY_RU_NAME: "https://example.com/marketplace/callback" });
    expect(url.config).toBeNull();
    expect(url.problems[0]).toMatch(/web address/);
    expect(readEbaySettings({ ...good, NEXT_PUBLIC_EBAY_CLIENT_SECRET: "x" }).problems[0]).toMatch(
      /can be seen by anyone/,
    );
  });

  it("spots the Dev ID and keys that don't look right", () => {
    const devId = "1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d";
    const asId = readEbaySettings({ ...good, EBAY_CLIENT_ID: devId });
    expect(asId.config).toBeNull();
    expect(asId.problems[0]).toMatch(/EBAY_CLIENT_ID is your Dev ID/);
    expect(readEbaySettings({ ...good, EBAY_CLIENT_SECRET: devId }).problems[0]).toMatch(
      /EBAY_CLIENT_SECRET is your Dev ID/,
    );
    const odd = readEbaySettings({ ...good, EBAY_CLIENT_ID: "something-else" });
    expect(odd.config).not.toBeNull();
    expect(odd.problems[0]).toMatch(/doesn't look like an eBay App ID/);
    expect(readEbaySettings({ ...good, EBAY_RU_NAME: good.EBAY_CLIENT_ID }).config).toBeNull();
  });

  it("summarises the settings without revealing the Cert ID", () => {
    const summary = ebaySettingsSummary(good);
    expect(summary.appId).toBe(good.EBAY_CLIENT_ID);
    expect(summary.ruName).toBe(good.EBAY_RU_NAME);
    expect(summary.certId).toBe("PRD-1a…3a4b (36 characters)");
    expect(summary.certId).not.toContain("7a8b-9c0d");
  });

  it("can use the sandbox", () => {
    const { config } = readEbaySettings({ ...good, EBAY_ENVIRONMENT: "Sandbox" });
    expect(config?.hosts.auth).toBe("https://auth.sandbox.ebay.com");
  });
});

describe("deletionVerificationToken", () => {
  it("fits eBay's rules and stays the same", () => {
    const token = deletionVerificationToken({});
    expect(token).toMatch(/^[A-Za-z0-9_-]{32,80}$/);
    expect(deletionVerificationToken({})).toBe(token);
  });

  it("uses a chosen token if it's valid", () => {
    const chosen = "my_own-token_1234567890_abcdefghijkl";
    expect(deletionVerificationToken({ EBAY_VERIFICATION_TOKEN: chosen })).toBe(chosen);
    expect(deletionVerificationToken({ EBAY_VERIFICATION_TOKEN: "too short" })).not.toBe("too short");
  });
});

describe("token encryption", () => {
  it("round-trips and fails safely", () => {
    const stored = encryptToken("v^1.1#i^1#r^1#refresh", "secret-a");
    expect(stored).not.toContain("refresh");
    expect(decryptToken(stored, "secret-a")).toBe("v^1.1#i^1#r^1#refresh");
    expect(decryptToken(stored, "secret-b")).toBeNull();
    expect(decryptToken("garbage", "secret-a")).toBeNull();
    expect(decryptToken(null, "secret-a")).toBeNull();
  });
});

describe("OAuth", () => {
  const config = readEbaySettings(good).config!;

  it("builds eBay's consent link", () => {
    const url = new URL(authorizeUrl(config, "state123"));
    expect(url.origin + url.pathname).toBe("https://auth.ebay.com/oauth2/authorize");
    expect(url.searchParams.get("client_id")).toBe(good.EBAY_CLIENT_ID);
    expect(url.searchParams.get("redirect_uri")).toBe(good.EBAY_RU_NAME);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("state")).toBe("state123");
    expect(url.searchParams.get("scope")).toBe(
      "https://api.ebay.com/oauth/api_scope/sell.fulfillment.readonly https://api.ebay.com/oauth/api_scope/commerce.identity.readonly https://api.ebay.com/oauth/api_scope/sell.finances https://api.ebay.com/oauth/api_scope https://api.ebay.com/oauth/api_scope/sell.inventory.readonly",
    );
    expect(url.search).toContain("%20");
  });

  it("refreshes with the permissions the seller agreed to", async () => {
    const asked: string[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      asked.push(new URLSearchParams(String(init.body)).get("scope") ?? "");
      return new Response(JSON.stringify({ access_token: "a", expires_in: 7200 }));
    }) as unknown as typeof fetch;
    // Connected before postage costs: only the original two.
    await refreshAccessToken(config, "r", fetchImpl, grantedScopes(null));
    await refreshAccessToken(config, "r", fetchImpl, grantedScopes(EBAY_SCOPES.join(" ")));
    expect(asked[0]).toBe(ORIGINAL_SCOPES.join(" "));
    expect(asked[1]).toContain("sell.finances");
  });

  it("knows which connections can see postage and listings", () => {
    const beforeListings = ORIGINAL_SCOPES.concat("https://api.ebay.com/oauth/api_scope/sell.finances").join(" ");
    expect(hasPostageAccess(null)).toBe(false);
    expect(hasListingsAccess(null)).toBe(false);
    expect(hasPostageAccess(beforeListings)).toBe(true);
    expect(hasListingsAccess(beforeListings)).toBe(false);
    expect(hasListingsAccess(EBAY_SCOPES.join(" "))).toBe(true);
  });

  it("gets an app token for the signing key", async () => {
    let body = "";
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      body = String(init.body);
      return new Response(JSON.stringify({ access_token: "app", expires_in: 7200 }));
    }) as unknown as typeof fetch;
    await expect(applicationToken(config, fetchImpl)).resolves.toMatchObject({ accessToken: "app" });
    expect(new URLSearchParams(body).get("grant_type")).toBe("client_credentials");
    expect(new URLSearchParams(body).get("scope")).toBe("https://api.ebay.com/oauth/api_scope");
  });

  it("exchanges the code with the app's keys", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(
        JSON.stringify({
          access_token: "v^1.1#access",
          expires_in: 7200,
          refresh_token: "v^1.1#refresh",
          refresh_token_expires_in: 47304000,
          token_type: "User Access Token",
        }),
        { status: 200 },
      );
    }) as typeof fetch;
    const tokens = await exchangeCode(config, "v^1.1#i^1#code=", fetchImpl);
    expect(tokens.refreshToken).toBe("v^1.1#refresh");
    expect(seen!.url).toBe("https://api.ebay.com/identity/v1/oauth2/token");
    const headers = seen!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(
      `Basic ${Buffer.from(`${good.EBAY_CLIENT_ID}:${good.EBAY_CLIENT_SECRET}`).toString("base64")}`,
    );
    const body = new URLSearchParams(seen!.init.body as string);
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("v^1.1#i^1#code=");
    expect(body.get("redirect_uri")).toBe(good.EBAY_RU_NAME);
  });

  it("explains eBay's errors", async () => {
    const reply = (error: string) =>
      (async () => new Response(JSON.stringify({ error, error_description: "x" }), { status: 400 })) as unknown as typeof fetch;
    await expect(refreshAccessToken(config, "r", reply("invalid_grant"))).rejects.toMatchObject({
      code: "invalid_grant",
      message: expect.stringMatching(/sign in again/),
    });
    await expect(exchangeCode(config, "c", reply("invalid_client"))).rejects.toMatchObject({
      message: expect.stringMatching(/App ID .* Cert ID/),
    });
  });
});
