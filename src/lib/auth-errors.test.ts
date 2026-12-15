import { describe, expect, it } from "vitest";
import { authErrorMessage } from "./auth-errors";

describe("authErrorMessage", () => {
  it("explains Supabase's email limits", () => {
    for (const code of ["email_address_not_authorized", "over_email_send_rate_limit"]) {
      expect(authErrorMessage({ code, status: 400, message: "x" }, "sign-up")).toMatch(
        /turn off “Confirm email”/,
      );
    }
    // What the library really returns when hosted Supabase can't send the email.
    expect(
      authErrorMessage(
        { name: "AuthRetryableFetchError", status: 500, message: "Error sending confirmation email" },
        "sign-up",
      ),
    ).toMatch(/turn off “Confirm email”/);
  });

  it("points at the Vercel settings when Supabase can't be reached", () => {
    expect(
      authErrorMessage({ name: "AuthRetryableFetchError", status: 0, message: "fetch failed" }, "sign-up"),
    ).toMatch(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(authErrorMessage({ status: 401, message: "Invalid API key" }, "sign-up")).toMatch(
      /NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/,
    );
  });

  it("handles the everyday cases", () => {
    expect(authErrorMessage({ code: "invalid_credentials", status: 400, message: "x" }, "sign-in")).toBe(
      "That email and password don't match.",
    );
    expect(authErrorMessage({ code: "user_already_exists", status: 422, message: "x" }, "sign-up")).toMatch(
      /Sign in instead/,
    );
    expect(authErrorMessage({ code: "signup_disabled", status: 422, message: "x" }, "sign-up")).toMatch(
      /Allow new users to sign up/,
    );
  });

  it("sends unreadable replies to the setup check", () => {
    expect(
      authErrorMessage({ name: "AuthUnknownError", message: "Unexpected end of JSON input" }, "sign-in"),
    ).toMatch(/Check the site's setup/);
  });

  it("doesn't blame the URL for Supabase's own server errors", () => {
    expect(
      authErrorMessage({ name: "AuthRetryableFetchError", status: 500, message: "Database error saving new user" }, "sign-up"),
    ).toBe("Couldn't create the account. Supabase said: “Database error saving new user”");
  });

  it("shows Supabase's own words for anything unexpected", () => {
    expect(authErrorMessage({ code: "something_new", status: 500, message: "Database error saving new user" }, "sign-up")).toBe(
      "Couldn't create the account. Supabase said: “Database error saving new user”",
    );
  });
});
