import { describe, expect, it } from "vitest";
import { backgroundUrl } from "./background-url";

describe("backgroundUrl", () => {
  it("uses the site's main address on Vercel, even from a preview", () => {
    expect(
      backgroundUrl("https://ebay-bookkeeping-git-x-me.vercel.app", {
        VERCEL_PROJECT_PRODUCTION_URL: "ebay-bookkeeping.vercel.app",
      }),
    ).toBe("https://ebay-bookkeeping.vercel.app/api/background/ebay-sync");
  });

  it("falls back to the address you're using", () => {
    expect(backgroundUrl("http://localhost:3000", {})).toBe("http://localhost:3000/api/background/ebay-sync");
  });

  it("can be pointed elsewhere for testing or self-hosting", () => {
    expect(backgroundUrl("http://localhost:3000", { BACKGROUND_SYNC_ORIGIN: "http://172.17.0.1:3000/" })).toBe(
      "http://172.17.0.1:3000/api/background/ebay-sync",
    );
  });
});
