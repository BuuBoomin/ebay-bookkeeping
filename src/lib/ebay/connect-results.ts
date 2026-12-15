import { describeTokenError } from "./oauth";

// What the Settings page says after coming back from eBay (?ebay=...).
export const CONNECT_RESULTS = {
  connected: { tone: "good", text: "eBay is connected. Bringing in your sales now." },
  disconnected: { tone: "good", text: "eBay is disconnected. The sales already imported stay in your books." },
  declined: { tone: "warn", text: "eBay wasn't connected: access wasn't agreed to on eBay's page." },
  expired: {
    tone: "warn",
    text: "That eBay sign-in took too long, or finished in a different browser. Tap Connect eBay to try again.",
  },
  "not-configured": { tone: "warn", text: "Finish setting up the eBay connection first." },
  keys: { tone: "bad", text: describeTokenError("invalid_client", "") },
  runame: { tone: "bad", text: describeTokenError("invalid_request", "redirect_uri") },
  scope: { tone: "bad", text: describeTokenError("invalid_scope", "") },
  database: {
    tone: "bad",
    text: "Your database is missing the eBay tables. Run the setup script again (Settings won't lose anything), then connect.",
  },
  error: { tone: "bad", text: "Couldn't connect to eBay. Try again in a moment." },
} as const;

export type ConnectResult = keyof typeof CONNECT_RESULTS;

export function isConnectResult(value: unknown): value is ConnectResult {
  return typeof value === "string" && Object.hasOwn(CONNECT_RESULTS, value);
}

export function resultForAuthError(code: string): ConnectResult {
  if (code === "invalid_client") return "keys";
  if (code === "invalid_request") return "runame";
  if (code === "invalid_scope") return "scope";
  if (code === "invalid_grant") return "expired";
  return "error";
}
