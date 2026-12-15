import { describe, expect, it } from "vitest";
import {
  describeKey,
  describeUrl,
  normalizeSupabaseKey,
  normalizeSupabaseUrl,
  runConnectionChecks,
} from "./setup-check";

const REF = "abcdefghijklmnopqrst";
const PROJECT = `https://${REF}.supabase.co`;

describe("normalizeSupabaseUrl", () => {
  it.each([
    [PROJECT, PROJECT],
    [`${PROJECT}/`, PROJECT],
    [` ${PROJECT} `, PROJECT],
    [`"${PROJECT}"`, PROJECT],
    [`http://${REF}.supabase.co`, PROJECT],
    [`${PROJECT}/rest/v1/`, PROJECT],
    [`${PROJECT}/auth/v1`, PROJECT],
    [`${REF}.supabase.co`, PROJECT],
    [`https://supabase.com/dashboard/project/${REF}/settings/api`, PROJECT],
    ["http://127.0.0.1:54321", "http://127.0.0.1:54321"],
  ])("%j → %j", (raw, expected) => {
    expect(normalizeSupabaseUrl(raw)).toBe(expected);
  });

  it("gives up on things that aren't addresses", () => {
    expect(normalizeSupabaseUrl("")).toBe("");
    expect(normalizeSupabaseUrl(undefined)).toBe("");
    expect(normalizeSupabaseUrl("not a url at all")).toBe("");
  });
});

describe("normalizeSupabaseKey", () => {
  it("strips spaces and quotes", () => {
    expect(normalizeSupabaseKey(' "sb_publishable_abc" ')).toBe("sb_publishable_abc");
  });
});

describe("describeUrl", () => {
  it("is happy with a correct URL", () => {
    expect(describeUrl(PROJECT).status).toBe("ok");
  });
  it("says what it fixed", () => {
    const c = describeUrl(`${PROJECT}/rest/v1`);
    expect(c.status).toBe("warn");
    expect(c.detail).toContain(`using ${PROJECT}`);
  });
  it("flags a dashboard address it can't turn into a project URL", () => {
    expect(describeUrl("https://supabase.com/dashboard/projects").status).toBe("fail");
  });
  it("flags a missing setting", () => {
    expect(describeUrl(undefined).status).toBe("fail");
  });
});

describe("describeKey", () => {
  const V = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";
  it("accepts a publishable key", () => {
    expect(describeKey("sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH", V).status).toBe("ok");
  });
  it("rejects the secret key and says to replace it", () => {
    // Built at runtime so it can't be mistaken for a real key.
    const fakeSecret = `sb_secret_${"TEST".repeat(8)}`;
    const c = describeKey(fakeSecret, V);
    expect(c.status).toBe("fail");
    expect(c.detail).toMatch(/roll/);
    expect(c.detail).not.toContain("TESTTESTTESTTEST");
  });
  it("tells legacy anon and service_role keys apart", () => {
    const jwt = (role: string) =>
      `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.sig`;
    expect(describeKey(jwt("anon"), V).status).toBe("ok");
    expect(describeKey(jwt("service_role"), V).status).toBe("fail");
  });
  it("rejects random text", () => {
    expect(describeKey("my-password", V).status).toBe("fail");
  });
});

describe("runConnectionChecks", () => {
  const reply = (status: number, body: string, headers: Record<string, string> = {}) =>
    new Response(body || null, { status, headers });

  const healthy = async (url: string) =>
    url.includes("/auth/v1/settings")
      ? reply(200, JSON.stringify({ external: {}, mailer_autoconfirm: true, disable_signup: true }))
      : url.includes("/rpc/")
        ? reply(401, JSON.stringify({ code: "42501", message: "permission denied for function period_summary" }))
        : reply(200, "[]");

  it("reports a healthy setup", async () => {
    const checks = await runConnectionChecks(PROJECT, "k", healthy);
    expect(checks.map((c) => [c.title, c.status])).toEqual([
      ["Connection to Supabase", "ok"],
      ["Confirm email", "ok"],
      ["New sign-ups", "ok"],
      ["Database tables", "ok"],
      ["Reports", "ok"],
    ]);
  });

  it("can leave the database checks to the signed-in checks", async () => {
    const checks = await runConnectionChecks(PROJECT, "k", healthy, { database: false });
    expect(checks.map((c) => c.title)).not.toContain("Reports");
  });

  it("explains an empty reply (the 'Unexpected end of JSON input' case)", async () => {
    const checks = await runConnectionChecks(PROJECT, "k", async () => reply(405, ""));
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ status: "fail" });
    expect(checks[0].detail).toContain("HTTP 405 and an empty reply");
  });

  it("describes a web page instead of dumping its HTML", async () => {
    const checks = await runConnectionChecks(PROJECT, "k", async () => reply(404, "<!DOCTYPE html><html></html>"));
    expect(checks[0].detail).toContain("HTTP 404 and a web page");
  });

  it("explains a rejected key", async () => {
    const checks = await runConnectionChecks(PROJECT, "k", async () =>
      reply(401, JSON.stringify({ message: "Invalid API key" })),
    );
    expect(checks[0].detail).toMatch(/rejected the key.*Invalid API key/);
  });

  it("explains a redirect", async () => {
    const checks = await runConnectionChecks(PROJECT, "k", async () =>
      reply(301, "", { location: "https://elsewhere.example" }),
    );
    expect(checks[0].detail).toContain("elsewhere.example");
  });

  it("explains an address with no server", async () => {
    const checks = await runConnectionChecks(PROJECT, "k", async () => {
      throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } });
    });
    expect(checks[0].detail).toMatch(/no server at that address/);
  });

  it("spots a missing setup script and email confirmation left on", async () => {
    const fetchImpl = async (url: string) =>
      url.includes("/auth/v1/settings")
        ? reply(200, JSON.stringify({ external: {}, mailer_autoconfirm: false, disable_signup: false }))
        : url.includes("/rpc/")
          ? reply(404, JSON.stringify({ code: "PGRST202", message: "Could not find the function" }))
          : reply(404, JSON.stringify({ code: "PGRST205", message: "Could not find the table 'public.settings'" }));
    const checks = await runConnectionChecks(PROJECT, "k", fetchImpl);
    expect(checks.map((c) => [c.title, c.status])).toEqual([
      ["Connection to Supabase", "ok"],
      ["Confirm email", "warn"],
      ["New sign-ups", "warn"],
      ["Database tables", "fail"],
      ["Reports", "fail"],
    ]);
  });
});
