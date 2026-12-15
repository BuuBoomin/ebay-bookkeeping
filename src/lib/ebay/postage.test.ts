import { describe, expect, it } from "vitest";
import { transactionToLabel } from "./postage";

const label = {
  transactionId: "05-12345-67890",
  transactionType: "SHIPPING_LABEL",
  transactionStatus: "PAYOUT",
  transactionDate: "2026-12-02T03:04:05.678Z",
  bookingEntry: "DEBIT",
  orderId: "12-34567-89012",
  amount: { value: "11.95", currency: "AUD" },
  transactionMemo: "Shipping label purchase",
};

describe("postage labels from eBay money records", () => {
  it("turns a label charge into a positive amount for its order", () => {
    expect(transactionToLabel(label)).toEqual({
      label_key: "05-12345-67890:DEBIT:2026-12-02T03:04:05.678Z",
      transaction_id: "05-12345-67890",
      ebay_order_id: "12-34567-89012",
      amount: 11.95,
      transacted_at: "2026-12-02T03:04:05.678Z",
      memo: "Shipping label purchase",
    });
  });

  it("turns a cancelled label's refund into a negative amount with its own key", () => {
    const refund = transactionToLabel({ ...label, bookingEntry: "CREDIT", transactionDate: "2026-12-03T00:00:00.000Z" });
    expect(refund?.amount).toBe(-11.95);
    expect(refund?.label_key).toBe("05-12345-67890:CREDIT:2026-12-03T00:00:00.000Z");
  });

  it("finds the order in references when orderId is missing", () => {
    const row = transactionToLabel({
      ...label,
      orderId: undefined,
      references: [
        { referenceId: "1234", referenceType: "ITEM_ID" },
        { referenceId: "99-1-2", referenceType: "ORDER_ID" },
      ],
    });
    expect(row?.ebay_order_id).toBe("99-1-2");
  });

  it("skips failed payments, labels without an order and other money records", () => {
    expect(transactionToLabel({ ...label, transactionStatus: "FAILED" })).toBeNull();
    expect(transactionToLabel({ ...label, orderId: undefined })).toBeNull();
    expect(transactionToLabel({ ...label, transactionType: "SALE" })).toBeNull();
    expect(transactionToLabel({ ...label, amount: { value: "abc" } })).toBeNull();
    expect(transactionToLabel({ ...label, transactionId: undefined })).toBeNull();
  });
});
