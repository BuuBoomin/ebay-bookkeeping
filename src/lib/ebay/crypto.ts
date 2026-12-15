import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

// eBay tokens are encrypted before they're saved, with a key made from your
// eBay Cert ID (EBAY_CLIENT_SECRET), which only the website knows. Someone
// who could read the database still couldn't use them.

const VERSION = "v1";

function keyFrom(secret: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "resale-ledger", "ebay-tokens", 32));
}

export function encryptToken(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${VERSION}.${Buffer.concat([iv, body, cipher.getAuthTag()]).toString("base64url")}`;
}

/** The token, or null if it can't be read (e.g. the Cert ID changed). */
export function decryptToken(stored: string | null | undefined, secret: string): string | null {
  if (!stored?.startsWith(`${VERSION}.`)) return null;
  try {
    const raw = Buffer.from(stored.slice(VERSION.length + 1), "base64url");
    if (raw.length < 12 + 16 + 1) return null;
    const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(raw.length - 16));
    return Buffer.concat([decipher.update(raw.subarray(12, raw.length - 16)), decipher.final()]).toString(
      "utf8",
    );
  } catch {
    return null;
  }
}
