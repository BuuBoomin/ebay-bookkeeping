import { describe, expect, it } from "vitest";
import { runSignedInChecks } from "./setup-check-user";

type Result = { data: unknown; error: { message: string; code?: string } | null };

function fakeClient(opts: {
  table?: Result;
  tables?: Record<string, Result>;
  rpc?: Result;
  upload?: Result;
  remove?: Result;
}) {
  const ok: Result = { data: [], error: null };
  const removed: string[][] = [];
  const client = {
    from: (name: string) => ({
      select: () => ({ limit: async () => opts.tables?.[name] ?? opts.table ?? ok }),
    }),
    rpc: () => ({ single: async () => opts.rpc ?? { data: {}, error: null } }),
    storage: {
      from: () => ({
        upload: async () => opts.upload ?? { data: { path: "x" }, error: null },
        remove: async (paths: string[]) => {
          removed.push(paths);
          return opts.remove ?? { data: [{ name: paths[0] }], error: null };
        },
      }),
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test double
  return { client: client as any, removed };
}

describe("runSignedInChecks", () => {
  it("passes a working setup and cleans up its test upload", async () => {
    const { client, removed } = fakeClient({});
    const checks = await runSignedInChecks(client, "user-1");
    expect(checks.map((c) => [c.title, c.status])).toEqual([
      ["Your data tables", "ok"],
      ["Listing costs", "ok"],
      ["Reports", "ok"],
      ["Receipt storage", "ok"],
    ]);
    expect(removed).toHaveLength(1);
    expect(removed[0][0]).toMatch(/^user-1\/setup-check-\d+\.png$/);
  });

  it("points a database that was never set up at the setup script", async () => {
    const { client } = fakeClient({
      table: { data: null, error: { code: "PGRST205", message: "Could not find the table 'public.sales'" } },
      rpc: { data: null, error: { code: "PGRST202", message: "Could not find the function" } },
      upload: { data: null, error: { message: "Bucket not found" } },
    });
    const checks = await runSignedInChecks(client, "user-1");
    expect(checks.map((c) => c.status)).toEqual(["fail", "fail", "fail", "fail"]);
    expect(checks[0].detail).toMatch(/tables .* are missing/);
    expect(checks[1].detail).toMatch(/eBay listings are missing/);
    expect(checks[2].detail).toMatch(/reports are missing/);
    expect(checks[3].detail).toMatch(/bucket is missing/);
    for (const c of checks) expect(c.detail).toMatch(/setup script/);
  });

  it("spots a database set up before postage costs were added", async () => {
    const { client } = fakeClient({
      tables: {
        ebay_postage_labels: {
          data: null,
          error: { code: "PGRST205", message: "Could not find the table 'public.ebay_postage_labels'" },
        },
      },
    });
    const checks = await runSignedInChecks(client, "user-1");
    expect(checks[0]).toMatchObject({ title: "Your data tables", status: "fail" });
    expect(checks[0].detail).toMatch(/setup script/);
  });

  it("spots missing permissions", async () => {
    const { client } = fakeClient({
      table: { data: null, error: { code: "42501", message: "permission denied for table sales" } },
      upload: { data: null, error: { message: "new row violates row-level security policy" } },
    });
    const checks = await runSignedInChecks(client, "user-1");
    expect(checks[0]).toMatchObject({ status: "fail" });
    expect(checks[0].detail).toMatch(/isn't letting/);
    expect(checks[3].detail).toMatch(/isn't letting you upload/);
  });

  it("notices when a test upload can't be deleted", async () => {
    const { client } = fakeClient({ remove: { data: [], error: null } });
    const checks = await runSignedInChecks(client, "user-1");
    expect(checks[3]).toMatchObject({ status: "fail" });
    expect(checks[3].detail).toMatch(/delete receipts/);
  });
});
