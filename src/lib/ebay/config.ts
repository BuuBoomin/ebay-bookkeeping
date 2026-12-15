import { createHash } from "node:crypto";
import { SUPABASE_URL } from "@/lib/supabase/env";

// eBay settings live in Vercel's environment variables. None of them start
// with NEXT_PUBLIC_, so they stay on the server and never reach the browser.

export type EbayEnvironment = "production" | "sandbox";

export type EbayConfig = {
  clientId: string;
  clientSecret: string;
  ruName: string;
  environment: EbayEnvironment;
  hosts: { auth: string; api: string; apiz: string };
};

export const FINANCES_SCOPE = "https://api.ebay.com/oauth/api_scope/sell.finances";

/** What connections made before postage costs came in were allowed. */
export const ORIGINAL_SCOPES = [
  "https://api.ebay.com/oauth/api_scope/sell.fulfillment.readonly",
  "https://api.ebay.com/oauth/api_scope/commerce.identity.readonly",
];

/** The app-level permission, also used to make the site's signing key. */
export const APP_SCOPE = "https://api.ebay.com/oauth/api_scope";

/** Read-only access to the seller's listings. */
export const INVENTORY_READ_SCOPE = "https://api.ebay.com/oauth/api_scope/sell.inventory.readonly";

/**
 * Listings come from eBay's Trading API, which takes a user sign-in made with
 * eBay's basic permission; read-only inventory covers any listing check that
 * asks for a sell permission.
 */
export const LISTINGS_SCOPES = [APP_SCOPE, INVENTORY_READ_SCOPE];

/**
 * Read-only access to orders and the seller's eBay username, eBay's money
 * records for postage label charges (eBay has no read-only version of that
 * one; the site only ever reads), and the seller's listings.
 */
export const EBAY_SCOPES = [...ORIGINAL_SCOPES, FINANCES_SCOPE, ...LISTINGS_SCOPES];

/** The permissions a saved connection was given. */
export function grantedScopes(saved: string | null | undefined): string[] {
  const scopes = (saved ?? "").split(/\s+/).filter(Boolean);
  return scopes.length ? scopes : ORIGINAL_SCOPES;
}

/** Whether the seller has let the site read postage label charges. */
export function hasPostageAccess(scopes: string | null | undefined): boolean {
  return grantedScopes(scopes).includes(FINANCES_SCOPE);
}

/** Whether the seller has let the site read their listings. */
export function hasListingsAccess(scopes: string | null | undefined): boolean {
  return grantedScopes(scopes).includes(INVENTORY_READ_SCOPE);
}

const HOSTS: Record<EbayEnvironment, EbayConfig["hosts"]> = {
  production: {
    auth: "https://auth.ebay.com",
    api: "https://api.ebay.com",
    apiz: "https://apiz.ebay.com",
  },
  sandbox: {
    auth: "https://auth.sandbox.ebay.com",
    api: "https://api.sandbox.ebay.com",
    apiz: "https://apiz.sandbox.ebay.com",
  },
};

export const EBAY_VARIABLES = {
  clientId: "EBAY_CLIENT_ID",
  clientSecret: "EBAY_CLIENT_SECRET",
  ruName: "EBAY_RU_NAME",
} as const;

type Env = Record<string, string | undefined>;

function clean(value: string | undefined): string {
  return (value ?? "").trim().replace(/^["'](.*)["']$/, "$1").trim();
}

export type EbaySettings = {
  /** Usable settings, or null if something required is missing. */
  config: EbayConfig | null;
  /** Variables that still need adding in Vercel. */
  missing: string[];
  /** Mistakes worth pointing out. */
  problems: string[];
  environment: EbayEnvironment;
};

export function readEbaySettings(env: Env = process.env): EbaySettings {
  const clientId = clean(env.EBAY_CLIENT_ID);
  const clientSecret = clean(env.EBAY_CLIENT_SECRET);
  const ruName = clean(env.EBAY_RU_NAME);
  const environment: EbayEnvironment =
    clean(env.EBAY_ENVIRONMENT).toLowerCase() === "sandbox" ? "sandbox" : "production";

  const missing: string[] = [];
  if (!clientId) missing.push(EBAY_VARIABLES.clientId);
  if (!clientSecret) missing.push(EBAY_VARIABLES.clientSecret);
  if (!ruName) missing.push(EBAY_VARIABLES.ruName);

  const problems: string[] = [];
  const blocking: string[] = [];
  const other = environment === "production" ? "Sandbox" : "Production";
  const otherTag = environment === "production" ? "SBX" : "PRD";
  if (clientId && clientId.toUpperCase().includes(`-${otherTag}-`)) {
    problems.push(
      `EBAY_CLIENT_ID is a ${other} App ID. Use the App ID from your ${environment === "production" ? "Production" : "Sandbox"} keyset.`,
    );
  }
  if (clientSecret && clientSecret.toUpperCase().startsWith(`${otherTag}-`)) {
    problems.push(
      `EBAY_CLIENT_SECRET is a ${other} Cert ID. Use the Cert ID from your ${environment === "production" ? "Production" : "Sandbox"} keyset.`,
    );
  }
  // The Dev ID (a UUID) is easy to paste by mistake: eBay shows all three together.
  if (clientId && UUID.test(clientId)) {
    blocking.push(
      "EBAY_CLIENT_ID is your Dev ID. Use the App ID (Client ID) instead, which looks like YourName-AppName-PRD-1a2b3c4d5-6e7f8a9b.",
    );
  } else if (clientId && !/-(PRD|SBX)-/i.test(clientId)) {
    problems.push(
      "EBAY_CLIENT_ID doesn't look like an eBay App ID, which looks like YourName-AppName-PRD-1a2b3c4d5-6e7f8a9b. Check it's the App ID (Client ID), not the Dev ID or Cert ID.",
    );
  }
  if (clientSecret && UUID.test(clientSecret)) {
    blocking.push("EBAY_CLIENT_SECRET is your Dev ID. Use the Cert ID (Client Secret) instead, which starts with PRD-.");
  } else if (clientSecret && !/^(PRD|SBX)-/i.test(clientSecret)) {
    problems.push("EBAY_CLIENT_SECRET doesn't look like an eBay Cert ID, which starts with PRD-.");
  }
  if (ruName && (ruName === clientId || ruName === clientSecret)) {
    blocking.push(
      "EBAY_RU_NAME is the same as one of your keys. It should be the RuName from the User Tokens page, which looks like Your_Name-YourName-YourAp-abcdefg.",
    );
  }
  if (clientId && clientId === clientSecret) {
    blocking.push("EBAY_CLIENT_ID and EBAY_CLIENT_SECRET are the same. The first is the App ID, the second the Cert ID.");
  }
  if (ruName && /^https?:|\//i.test(ruName)) {
    blocking.push(
      "EBAY_RU_NAME is a web address. It should be the RuName eBay shows next to your redirect settings, which looks like Your_Name-YourName-YourAp-abcdefg.",
    );
  } else if (ruName && /\s/.test(ruName)) {
    blocking.push("EBAY_RU_NAME has a space in it. Copy the RuName again from eBay.");
  }
  for (const name of ["NEXT_PUBLIC_EBAY_CLIENT_SECRET", "NEXT_PUBLIC_EBAY_CERT_ID"]) {
    if (env[name]) {
      problems.push(
        `Delete ${name} in Vercel: anything starting with NEXT_PUBLIC_ can be seen by anyone. The Cert ID belongs in EBAY_CLIENT_SECRET.`,
      );
    }
  }
  problems.push(...blocking);

  const testServer = clean(env.EBAY_TEST_SERVER);
  const hosts = testServer
    ? { auth: testServer, api: testServer, apiz: testServer }
    : HOSTS[environment];

  const config =
    missing.length === 0 && blocking.length === 0
      ? { clientId, clientSecret, ruName, environment, hosts }
      : null;
  return { config, missing, problems, environment };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Show the start and end of a secret, so it can be checked without revealing it. */
export function maskSecret(value: string): string {
  if (!value) return "";
  if (value.length <= 12) return "•".repeat(value.length);
  return `${value.slice(0, 6)}…${value.slice(-4)} (${value.length} characters)`;
}

/**
 * What the site is using, for checking against eBay's pages. The App ID and
 * RuName aren't secret (they're in eBay's sign-in link); the Cert ID is masked.
 */
export function ebaySettingsSummary(env: Env = process.env) {
  return {
    appId: clean(env.EBAY_CLIENT_ID),
    certId: maskSecret(clean(env.EBAY_CLIENT_SECRET)),
    ruName: clean(env.EBAY_RU_NAME),
    environment: readEbaySettings(env).environment,
  };
}

export function ebayConfig(): EbayConfig | null {
  return readEbaySettings().config;
}

/**
 * The verification token for eBay's account deletion notifications: set
 * EBAY_VERIFICATION_TOKEN to choose one, otherwise one is made from your
 * Supabase project address so it stays the same between deploys. It only
 * proves to eBay that the notification address is yours; it unlocks nothing.
 * 32-80 letters, digits, hyphens and underscores, as eBay requires.
 */
export function deletionVerificationToken(env: Env = process.env): string {
  const chosen = clean(env.EBAY_VERIFICATION_TOKEN);
  if (/^[A-Za-z0-9_-]{32,80}$/.test(chosen)) return chosen;
  const seed = SUPABASE_URL ?? "resale-ledger";
  return `rl_${createHash("sha256").update(`ebay-account-deletion:${seed}`).digest("base64url")}`;
}

/** Page paths eBay sends people and notifications to. */
export const EBAY_PATHS = {
  accepted: "/marketplace/callback",
  declined: "/marketplace/callback?declined=1",
  deletion: "/api/marketplace-account-deletion",
  privacy: "/privacy",
} as const;
