import { describe, expect, it } from "vitest";
import { setupScript } from "../../scripts/embed-setup-script.mjs";
import { SETUP_SCRIPT } from "./setup-script";

describe("embedded setup script", () => {
  it("matches the migration files (run `node scripts/embed-setup-script.mjs` if not)", () => {
    expect(SETUP_SCRIPT).toBe(setupScript());
  });

  it("includes every part", () => {
    expect(SETUP_SCRIPT).toContain("create table if not exists public.sales");
    expect(SETUP_SCRIPT).toContain("create table if not exists public.ebay_connections");
  });
});
