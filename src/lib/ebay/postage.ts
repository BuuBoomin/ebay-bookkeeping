import { fromCents, toCents } from "@/lib/money";
import type { EbayTransaction } from "./api";

/** A postage label charge or refund, as saved by ebay_save_postage. */
export type LabelRow = {
  label_key: string;
  transaction_id: string;
  ebay_order_id: string;
  /** Positive for a charge, negative for a refund (a cancelled label). */
  amount: number;
  transacted_at: string;
  memo: string | null;
};

function orderIdOf(t: EbayTransaction): string | null {
  if (t.orderId) return t.orderId;
  const ref = t.references?.find((r) => r.referenceType?.toUpperCase() === "ORDER_ID");
  return ref?.referenceId || null;
}

/**
 * A postage label money record as a row to save, or null if it isn't one
 * (or isn't for an order, or eBay says the payment failed).
 */
export function transactionToLabel(t: EbayTransaction): LabelRow | null {
  if (t.transactionType && t.transactionType !== "SHIPPING_LABEL") return null;
  if (t.transactionStatus === "FAILED") return null;
  const orderId = orderIdOf(t);
  const value = t.amount?.value;
  if (!t.transactionId || !orderId || !t.transactionDate || value === undefined || value === "") {
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const credit = t.bookingEntry?.toUpperCase() === "CREDIT";
  const cents = Math.abs(toCents(n)) * (credit ? -1 : 1);
  const entry = credit ? "CREDIT" : "DEBIT";
  return {
    label_key: `${t.transactionId}:${entry}:${t.transactionDate}`,
    transaction_id: t.transactionId,
    ebay_order_id: orderId,
    amount: fromCents(cents),
    transacted_at: t.transactionDate,
    memo: t.transactionMemo?.slice(0, 500) ?? null,
  };
}
