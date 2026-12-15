import { describe, expect, it } from "vitest";
import { saleIncomeCents, saleProfitCents, summarize } from "./calc";

describe("sale maths", () => {
  const sale = {
    sale_price: 45,
    shipping_charged: 10,
    refunded: 0,
    fees: 6.6,
    shipping_cost: 9.2,
    cost_of_goods: 15,
  };

  it("adds postage charged to income and takes off refunds", () => {
    expect(saleIncomeCents(sale)).toBe(5500);
    expect(saleIncomeCents({ ...sale, refunded: 5 })).toBe(5000);
  });

  it("takes fees, postage and item cost off profit", () => {
    expect(saleProfitCents(sale)).toBe(2420);
  });
});

describe("summarize", () => {
  it("matches the database smoke test numbers", () => {
    const s = summarize({
      sales_count: 1,
      income: 55,
      fees: 6.6,
      shipping_cost: 9.2,
      cost_of_goods: 15,
      purchases_total: 20,
      expenses_total: 4.99,
      stock_count: 1,
      stock_cost: 7.5,
    });
    expect(s.sellingCosts).toBe(1580);
    expect(s.cashProfit).toBe(5500 - 1580 - 2000 - 499);
    expect(s.itemProfit).toBe(5500 - 1580 - 1500 - 499);
    expect(s.stockCost).toBe(750);
  });
});
