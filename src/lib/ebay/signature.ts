import { createHash, sign } from "node:crypto";

// eBay asks for signed requests to sellers' money records when the seller is
// registered in the UK or EU. This follows eBay's own signing library
// (github.com/eBay/digital-signature-nodejs-sdk): an Ed25519 signature over
// the request's method, path and host, and the signing key's public half
// (which eBay gives as a "JWE").

export type SigningKey = {
  /** The public key as eBay encrypted it, sent with each request. */
  jwe: string;
  /** The private key, as eBay's Key Management API returned it. */
  privateKey: string;
};

const BEGIN = "-----BEGIN PRIVATE KEY-----";
const END = "-----END PRIVATE KEY-----";

/** eBay returns the private key without the PEM lines around it. */
export function privateKeyPem(privateKey: string): string {
  const key = privateKey.trim();
  return key.startsWith(BEGIN) ? key : `${BEGIN}\n${key}\n${END}`;
}

export function contentDigest(body: string): string {
  return `sha-256=:${createHash("sha256").update(body).digest("base64")}:`;
}

/**
 * The headers that sign a request: x-ebay-signature-key, Signature-Input and
 * Signature, plus Content-Digest when there's a body. The query string isn't
 * part of the signature.
 */
export function signatureHeaders({
  method,
  url,
  key,
  body,
  created = Math.floor(Date.now() / 1000),
}: {
  method: string;
  url: string;
  key: SigningKey;
  body?: string;
  created?: number;
}): Record<string, string> {
  const { pathname, host } = new URL(url);
  const headers: Record<string, string> = { "x-ebay-signature-key": key.jwe };
  if (body) headers["content-digest"] = contentDigest(body);

  const components = [
    ...(body ? ["content-digest"] : []),
    "x-ebay-signature-key",
    "@method",
    "@path",
    "@authority",
  ];
  const values: Record<string, string> = {
    ...headers,
    "@method": method.toUpperCase(),
    "@path": pathname,
    "@authority": host,
  };
  const params = `(${components.map((c) => `"${c}"`).join(" ")});created=${created}`;
  const base =
    components.map((c) => `"${c}": ${values[c]}`).join("\n") + `\n"@signature-params": ${params}`;
  const signature = sign(null, Buffer.from(base), privateKeyPem(key.privateKey)).toString("base64");

  return {
    ...headers,
    "signature-input": `sig1=${params}`,
    signature: `sig1=:${signature}:`,
  };
}
