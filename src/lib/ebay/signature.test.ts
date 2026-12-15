import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { contentDigest, privateKeyPem, signatureHeaders } from "./signature";

// Published test values from eBay's own signing library
// (github.com/eBay/digital-signature-nodejs-sdk, __tests__/test.json). The
// key is given bare, the way eBay's Key Management API returns keys.
const EBAY_TEST_KEY = "MC4CAQAwBQYDK2VwBCIEIJ+DYvh6SEqVTm50DFtMDoQikTmiCqirVv9mWG9qfSnF";
const EBAY_TEST_JWE =
  "eyJhbGciOiJBMjU2R0NNS1ciLCJlbmMiOiJBMjU2R0NNIiwiemlwIjoiREVGIiwiaXYiOiJvSzFwdXJNVHQtci14VUwzIiwidGFnIjoiTjB4WjI4ZklZckFmYkd5UWFrTnpjZyJ9.AYdKU7ObIc7Z764OrlKpwUViK8Rphxl0xMP9v2_o9mI.1DbZiSQNRK6pLeIw.Yzp3IDV8RM_h_lMAnwGpMA4DXbaDdmqAh-65kO9xyDgzHD6s0kY3p-yO6oPR9kEcAbjGXIULeQKWVYzbfHKwXTY09Npj_mNuO5yxgZtWnL55uIgP2HL1So2dKkZRK0eyPa6DEXJT71lPtwZtpIGyq9R5h6s3kGMbqA.m4t_MX4VnlXJGx1X_zZ-KQ";

describe("eBay request signatures", () => {
  it("matches eBay's library for a request with a body", () => {
    expect(contentDigest('{"hello": "world"}')).toBe(
      "sha-256=:X48E9qOokqqrvdts8nOJRJN3OWDUoyWxBf7kbu9DBPE=:",
    );
    const headers = signatureHeaders({
      method: "POST",
      url: "https://localhost:8080/test",
      key: { jwe: EBAY_TEST_JWE, privateKey: EBAY_TEST_KEY },
      body: '{"hello": "world"}',
      created: 1663459378,
    });
    expect(headers["signature-input"]).toBe(
      'sig1=("content-digest" "x-ebay-signature-key" "@method" "@path" "@authority");created=1663459378',
    );
    expect(headers.signature).toBe(
      "sig1=:gkk7dqudw21DFHDVBoRUWe/F6/2hTEmWRFDBxiN6COD4PjozXziiDFML1nFHu+0UcMXC/niltxzABjnugu4DCA==:",
    );
    expect(headers["x-ebay-signature-key"]).toBe(EBAY_TEST_JWE);
  });

  it("signs a GET without the query string or a digest", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const bare = privateKey
      .export({ type: "pkcs8", format: "pem" })
      .toString()
      .replace(/-----[^-]+-----/g, "")
      .replace(/\s/g, "");
    const headers = signatureHeaders({
      method: "get",
      url: "https://apiz.ebay.com/sell/finances/v1/transaction?filter=x&limit=1000",
      key: { jwe: "the-jwe", privateKey: bare },
      created: 1700000000,
    });
    expect(headers["content-digest"]).toBeUndefined();
    expect(headers["signature-input"]).toBe(
      'sig1=("x-ebay-signature-key" "@method" "@path" "@authority");created=1700000000',
    );
    const base = [
      '"x-ebay-signature-key": the-jwe',
      '"@method": GET',
      '"@path": /sell/finances/v1/transaction',
      '"@authority": apiz.ebay.com',
      '"@signature-params": ("x-ebay-signature-key" "@method" "@path" "@authority");created=1700000000',
    ].join("\n");
    const signature = Buffer.from(headers.signature.slice("sig1=:".length, -1), "base64");
    expect(verify(null, Buffer.from(base), publicKey, signature)).toBe(true);
  });

  it("accepts the private key with or without PEM lines", () => {
    const pem = privateKeyPem(" abc ");
    expect(pem.split("\n")).toEqual(["-----BEGIN PRIVATE KEY-----", "abc", "-----END PRIVATE KEY-----"]);
    expect(privateKeyPem(pem)).toBe(pem);
  });
});
