import { describe, expect, it } from "vitest";
import { allocate, orderToSales, type EbayOrder } from "./orders";

const aud = (value: string) => ({ value, currency: "AUD" });

const single: EbayOrder = {
  orderId: "12-34567-89012",
  creationDate: "2026-12-14T22:30:00.000Z", // 15 December in Sydney
  orderPaymentStatus: "PAID",
  cancelStatus: { cancelState: "NONE_REQUESTED" },
  pricingSummary: {
    priceSubtotal: aud("45.00"),
    deliveryCost: aud("9.95"),
    total: aud("54.95"),
  },
  paymentSummary: { refunds: [] },
  totalMarketplaceFee: aud("7.42"),
  lineItems: [
    {
      lineItemId: "10001",
      legacyItemId: "335512345678",
      title: "Vintage brass lamp",
      quantity: 1,
      lineItemCost: aud("45.00"),
      deliveryCost: { shippingCost: aud("9.95") },
      refunds: [],
    },
  ],
};

describe("allocate", () => {
  it("splits in proportion and adds back up exactly", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(1000, [3, 1])).toEqual([750, 250]);
    expect(allocate(742, [4500, 1500])).toEqual([557, 185]);
    expect(allocate(5, [0, 0])).toEqual([3, 2]);
    expect(allocate(0, [10, 20])).toEqual([0, 0]);
    const parts = allocate(9999, [3, 7, 11, 13]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(9999);
  });
});

describe("orderToSales", () => {
  it("turns a simple order into one sale", () => {
    const { rows, currency, skipped } = orderToSales(single, "Australia/Sydney");
    expect(skipped).toBeNull();
    expect(currency).toBe("AUD");
    expect(rows).toEqual([
      {
        ebay_order_id: "12-34567-89012",
        ebay_line_item_id: "10001",
        ebay_item_id: "335512345678",
        sold_on: "2026-12-15",
        title: "Vintage brass lamp",
        sale_price: 45,
        shipping_charged: 9.95,
        fees: 7.42,
        refunded: 0,
        skip_if_new: false,
        quantity: 1,
      },
    ]);
  });

  it("uses the seller's timezone for the date", () => {
    expect(orderToSales(single, "America/Los_Angeles").rows[0].sold_on).toBe("2026-12-14");
  });

  it("splits fees, discounts and combined postage across several items", () => {
    const order: EbayOrder = {
      ...single,
      pricingSummary: {
        priceSubtotal: aud("60.00"),
        priceDiscount: aud("-6.00"), // 10% off the order
        deliveryCost: aud("20.00"),
        deliveryDiscount: aud("-5.00"), // combined postage
        total: aud("69.00"),
      },
      totalMarketplaceFee: aud("9.01"),
      lineItems: [
        {
          lineItemId: "A",
          title: "Mug",
          quantity: 2,
          lineItemCost: aud("40.00"),
          deliveryCost: { shippingCost: aud("10.00") },
        },
        {
          lineItemId: "B",
          title: "Plate",
          quantity: 1,
          lineItemCost: aud("20.00"),
          deliveryCost: { shippingCost: aud("10.00") },
        },
      ],
    };
    const { rows } = orderToSales(order, "UTC");
    expect(rows.map((r) => r.title)).toEqual(["2 × Mug", "Plate"]);
    expect(rows.map((r) => r.sale_price)).toEqual([36, 18]);
    expect(rows.map((r) => r.shipping_charged)).toEqual([7.5, 7.5]);
    const total = (key: "sale_price" | "shipping_charged" | "fees") =>
      Math.round(rows.reduce((s, r) => s + (r[key] ?? 0), 0) * 100);
    expect(total("sale_price") + total("shipping_charged")).toBe(6900);
    expect(total("fees")).toBe(901);
  });

  it("uses the promotion price when a line was discounted", () => {
    const order: EbayOrder = {
      ...single,
      pricingSummary: { total: aud("40.00") },
      lineItems: [{ ...single.lineItems![0], discountedLineItemCost: aud("40.00") }],
    };
    expect(orderToSales(order, "UTC").rows[0].sale_price).toBe(40);
  });

  it("records refunds per line, or spreads an order refund", () => {
    const perLine: EbayOrder = {
      ...single,
      lineItems: [{ ...single.lineItems![0], refunds: [{ amount: aud("10.00") }] }],
    };
    expect(orderToSales(perLine, "UTC").rows[0].refunded).toBe(10);

    const orderLevel: EbayOrder = {
      ...single,
      paymentSummary: {
        refunds: [
          { amount: aud("12.50"), refundStatus: "REFUNDED" },
          { amount: aud("99.00"), refundStatus: "FAILED" },
        ],
      },
    };
    expect(orderToSales(orderLevel, "UTC").rows[0].refunded).toBe(12.5);
  });

  it("treats a cancelled order as fully refunded and doesn't add it if new", () => {
    const { rows } = orderToSales(
      { ...single, cancelStatus: { cancelState: "CANCELED" } },
      "UTC",
    );
    expect(rows[0].refunded).toBe(54.95);
    expect(rows[0].skip_if_new).toBe(true);
  });

  it("leaves fees alone when eBay hasn't worked them out yet", () => {
    const noFee = { ...single, totalMarketplaceFee: undefined };
    expect(orderToSales(noFee, "UTC").rows[0].fees).toBeNull();
  });

  it("skips orders that haven't been paid", () => {
    expect(orderToSales({ ...single, orderPaymentStatus: "PENDING" }, "UTC")).toMatchObject({
      rows: [],
      skipped: "unpaid",
    });
  });
});
