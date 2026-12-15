import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SETUP_SCRIPT } from "./setup-script";

describe("embedded setup script", () => {
  it("matches the migration file (run `node scripts/embed-setup-script.mjs` if not)", () => {
    const file = readFileSync("supabase/migrations/20261215000000_bookkeeping.sql", "utf8");
    expect(SETUP_SCRIPT).toBe(file);
  });
});
