import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({}));

import { routeQuestion } from "./intents";
import { validateQuery } from "./tools";

describe("routeQuestion", () => {
  it("understands the six questions", () => {
    expect(routeQuestion("What if they take $90?")).toEqual({ op: "simulateOffer", offerCents: 9_000 });
    expect(routeQuestion("Have I sold this before?")).toEqual({ op: "findMyExactSales", name: "" });
    expect(routeQuestion("How much did I make this month?")).toEqual({ op: "getProfitReport", period: "this-month" });
    expect(routeQuestion("Which items have been listed for over 60 days?")).toEqual({ op: "getAgedListings", days: 60 });
    expect(routeQuestion("How much money do I have tied up in unsold stock?")).toEqual({ op: "getUnsoldCost" });
    expect(routeQuestion("Which items made me the most?")).toEqual({ op: "rankCompletedSales", period: "all" });
  });

  it("handles small rewordings", () => {
    expect(routeQuestion("what if the seller accepts 87.50")).toEqual({ op: "simulateOffer", offerCents: 8_750 });
    expect(routeQuestion("How much did I make last month")).toEqual({ op: "getProfitReport", period: "last-month" });
    expect(routeQuestion("profit this financial year")).toEqual({ op: "getProfitReport", period: "this-tax-year" });
    expect(routeQuestion("listings up more than 90 days")).toEqual({ op: "getAgedListings", days: 90 });
  });

  it("doesn't answer what it doesn't understand", () => {
    expect(routeQuestion("show all transactions")).toBeNull();
    expect(routeQuestion("delete my sales")).toBeNull();
    expect(routeQuestion("")).toBeNull();
  });
});

describe("validateQuery", () => {
  it("allows only the listed lookups with sensible values", () => {
    expect(validateQuery({ op: "getUnsoldCost" })).toEqual({ op: "getUnsoldCost" });
    expect(validateQuery({ op: "getProfitReport", period: "this-month" })).toEqual({ op: "getProfitReport", period: "this-month" });
    expect(validateQuery({ op: "getProfitReport", period: "1=1" })).toBeNull();
    expect(validateQuery({ op: "getAgedListings", days: -1 })).toBeNull();
    expect(validateQuery({ op: "getAgedListings", days: "60" })).toBeNull();
    expect(validateQuery({ op: "deleteSales" })).toBeNull();
    expect(validateQuery({ op: "findMyExactSales", name: "   " })).toBeNull();
    expect(validateQuery({ op: "findMyExactSales", name: "x".repeat(500) })).toMatchObject({ name: "x".repeat(200) });
    expect(validateQuery(null)).toBeNull();
  });
});
