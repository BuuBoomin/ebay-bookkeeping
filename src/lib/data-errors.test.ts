import { describe, expect, it } from "vitest";
import { explainDataError } from "./data-errors";

describe("explainDataError", () => {
  it("spots a database that hasn't been set up", () => {
    for (const e of [
      { code: "PGRST202", message: "Could not find the function public.period_summary(p_end, p_start) in the schema cache" },
      { code: "PGRST205", message: "Could not find the table 'public.sales' in the schema cache" },
      { code: "42P01", message: 'relation "public.sales" does not exist' },
      // A table from an older setup script that's missing a newer column.
      { code: "PGRST204", message: "Could not find the 'scopes' column of 'ebay_connections' in the schema cache" },
      { code: "42703", message: 'column ebay_connections.scopes does not exist' },
    ]) {
      expect(explainDataError(e)).toMatchObject({ title: "Your database isn't set up yet", showSetupScript: true });
    }
  });

  it("spots missing permissions", () => {
    expect(explainDataError({ code: "42501", message: "permission denied for table sales" }).title).toBe(
      "Your database is blocking the site",
    );
  });

  it("spots an expired sign-in", () => {
    expect(explainDataError({ code: "PGRST301", message: "JWT expired" }).title).toBe("Your sign-in has expired");
  });

  it("falls back to a general message", () => {
    expect(explainDataError({ code: "XX000", message: "boom" }).showSetupScript).toBe(false);
  });
});
