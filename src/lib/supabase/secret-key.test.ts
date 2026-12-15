import { describe, expect, it } from "vitest";
import { readSecretKey } from "./secret-key";

const jwt = (role: string) =>
  `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.sig`;

describe("readSecretKey", () => {
  it("is fine without one", () => {
    expect(readSecretKey({})).toEqual({ key: null, problem: null });
  });

  it("takes a secret key, quotes and all", () => {
    expect(readSecretKey({ SUPABASE_SECRET_KEY: ' "sb_secret_abc123" ' }).key).toBe("sb_secret_abc123");
  });

  it("takes the older service_role key", () => {
    expect(readSecretKey({ SUPABASE_SERVICE_ROLE_KEY: jwt("service_role") }).key).toBe(jwt("service_role"));
  });

  it("spots the publishable or anon key in its place", () => {
    expect(readSecretKey({ SUPABASE_SECRET_KEY: "sb_publishable_abc" })).toMatchObject({
      key: null,
      problem: expect.stringMatching(/publishable key/),
    });
    expect(readSecretKey({ SUPABASE_SECRET_KEY: jwt("anon") }).problem).toMatch(/anon key/);
    expect(readSecretKey({ SUPABASE_SECRET_KEY: "hello" }).problem).toMatch(/doesn't look like/);
  });

  it("refuses a key that would be public", () => {
    const result = readSecretKey({
      SUPABASE_SECRET_KEY: "sb_secret_abc",
      NEXT_PUBLIC_SUPABASE_SECRET_KEY: "sb_secret_abc",
    });
    expect(result.key).toBeNull();
    expect(result.problem).toMatch(/NEXT_PUBLIC_SUPABASE_SECRET_KEY/);
  });
});
