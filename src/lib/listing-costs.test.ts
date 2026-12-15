import { describe, expect, it } from "vitest";
import { daysBetween, defaultsFrom, estimatedFee, estimateListing, standardFees, unitsCost, type CostStatus, type Defaults } from "./listing-costs";

const noExtras: Defaults = { rateBps: 0, fixedCents: 0, postageCents: 0, buyerPostageCents: 0, basis: { kind: "standard", site: "eBay US" } };

function cost(over: Partial<CostStatus> = {}): CostStatus {
  return {
    quantity: 1,
    cents: 5000,
    unitsSold: 0,
    est_fees: null,
    est_postage: null,
    est_buyer_postage: null,
    est_packaging: null,
    est_ads: null,
    ...over,
  };
}

describe("unitsCost", () => {
  it("splits 5 for $100 into $20 each: two sold is $40, $60 left", () => {
    expect(unitsCost(10000, 5, 0, 2)).toBe(4000);
    expect(unitsCost(10000, 5, 2, 5)).toBe(6000);
  });

  it("puts spare cents on the first units and always adds back to the total", () => {
    // $10 across 3: 3.34, 3.33, 3.33
    expect([0, 1, 2].map((i) => unitsCost(1000, 3, i, i + 1))).toEqual([334, 333, 333]);
    for (const [cents, qty] of [[1000, 3], [9999, 7], [1, 4], [0, 2], [12345, 100]]) {
      let sum = 0;
      for (let i = 0; i < qty; i++) sum += unitsCost(cents, qty, i, i + 1);
      expect(sum).toBe(cents);
      expect(unitsCost(cents, qty, 0, qty)).toBe(cents);
    }
  });

  it("ignores units outside the quantity", () => {
    expect(unitsCost(1000, 2, 2, 5)).toBe(0);
    expect(unitsCost(1000, 2, -3, 1)).toBe(500);
    expect(unitsCost(1000, 0, 0, 1)).toBe(0);
  });
});

describe("estimateListing", () => {
  it("works out the $45 lamp: $120 sale, $15 fees, $10 postage, $50 cost", () => {
    const e = estimateListing(12000, 1, cost({ est_fees: 15, est_postage: 10 }), noExtras);
    expect(e.profit).toBe(4500);
    expect(e.roiBps).toBe(9000); // 90%
    expect(e.stockCost).toBe(5000);
    expect(e.potentialProfit).toBe(4500);
  });

  it("never treats an unknown cost as zero", () => {
    const e = estimateListing(12000, 3, null, noExtras);
    expect(e.unitCost).toBeNull();
    expect(e.profit).toBeNull();
    expect(e.roiBps).toBeNull();
    expect(e.stockCost).toBeNull();
    expect(e.potentialProfit).toBeNull();
    expect(e.coveredUnits).toBe(0);
  });

  it("uses the next unit's cost once some have sold", () => {
    // 3 for $10: the first sold at 3.34, the next costs 3.33
    const e = estimateListing(1000, 2, cost({ quantity: 3, cents: 1000, unitsSold: 1 }), noExtras);
    expect(e.unitCost).toBe(333);
    expect(e.stockCost).toBe(666);
    expect(e.coveredUnits).toBe(2);
  });

  it("leaves the stock cost unknown when eBay shows more for sale than the cost covers", () => {
    const e = estimateListing(2000, 5, cost({ quantity: 2, cents: 1000 }), noExtras);
    expect(e.coveredUnits).toBe(2);
    expect(e.stockCost).toBeNull();
    expect(e.potentialProfit).toBeNull();
    expect(e.profit).toBe(1500);
  });

  it("uses eBay US's standard fee when there aren't enough sales to go on", () => {
    const d = defaultsFrom({ income: 0, fees: 0, postage: 0, postageCharged: 0, withPostage: 0, count: 0 }, "EBAY_US");
    expect(d).toMatchObject({ rateBps: 1360, fixedCents: 40, postageCents: null, basis: { kind: "standard", site: "eBay US" } });
    const e = estimateListing(10000, 1, cost({ cents: 4000 }), d);
    // 13.6% of $100 + $0.40 = $14.00; postage unknown, so left out and flagged
    expect(e.sellingCosts).toBe(1400);
    expect(e.postageIncluded).toBe(false);
    expect(e.profit).toBe(10000 - 1400 - 4000);
  });

  it("charges the smaller per-order fee on US orders of $10 or less", () => {
    const d = defaultsFrom({ income: 0, fees: 0, postage: 0, postageCharged: 0, withPostage: 0, count: 0 }, "EBAY_US");
    expect(estimatedFee(1000, d)).toBe(136 + 30);
    expect(estimatedFee(1001, d)).toBe(136 + 40);
  });

  it("follows the eBay site, and assumes eBay US when it isn't known", () => {
    expect(standardFees("EBAY_AU")).toMatchObject({ rateBps: 1340, fixedCents: 30 });
    expect(standardFees(null)).toMatchObject({ site: "eBay US", rateBps: 1360 });
    expect(standardFees("EBAY_MOTORS_US").site).toBe("eBay US");
  });

  it("learns fees and postage from your own sales", () => {
    const d = defaultsFrom({ income: 100000, fees: 12000, postage: 3000, postageCharged: 2000, withPostage: 3, count: 4 });
    expect(d).toMatchObject({ rateBps: 1200, fixedCents: 0, postageCents: 1000, buyerPostageCents: 500 });
  });

  it("lets a listing override every estimate", () => {
    const e = estimateListing(
      5000,
      1,
      cost({ cents: 1000, est_fees: 7, est_postage: 9, est_buyer_postage: 10, est_packaging: 1, est_ads: 2 }),
      { rateBps: 1360, fixedCents: 40, postageCents: 500, buyerPostageCents: 300, basis: { kind: "standard", site: "eBay US" } },
    );
    expect(e.revenue).toBe(6000);
    expect(e.sellingCosts).toBe(700 + 900 + 100 + 200);
    expect(e.profit).toBe(6000 - 1900 - 1000);
  });

  it("shows a potential loss as a negative profit", () => {
    const e = estimateListing(1000, 1, cost({ cents: 2000 }), noExtras);
    expect(e.profit).toBe(-1000);
    expect(e.roiBps).toBe(-5000);
  });
});

describe("daysBetween", () => {
  it("counts whole days and never goes negative", () => {
    const now = Date.parse("2026-12-15T12:00:00Z");
    expect(daysBetween("2026-12-15T00:00:00Z", now)).toBe(0);
    expect(daysBetween("2026-11-15T12:00:00Z", now)).toBe(30);
    expect(daysBetween("2027-01-01T00:00:00Z", now)).toBe(0);
  });
});
