import { fromCents, toCents } from "@/lib/money";
import { todayIn } from "@/lib/periods";

// The parts of eBay's Fulfillment API order this site uses. Field names are
// eBay's (sell/fulfillment/v1 Order and LineItem types). Amounts are strings.

export type EbayAmount = { value?: string; currency?: string };

export type EbayLineItem = {
  lineItemId?: string;
  legacyItemId?: string;
  title?: string;
  quantity?: number;
  /** Unit price × quantity, before discounts. */
  lineItemCost?: EbayAmount;
  /** After promotions; only sent when the line was discounted. */
  discountedLineItemCost?: EbayAmount;
  deliveryCost?: {
    shippingCost?: EbayAmount;
    handlingCost?: EbayAmount;
    discountAmount?: EbayAmount;
  };
  /** Refunds for this line: the seller's net amount, without eBay-collected tax. */
  refunds?: { amount?: EbayAmount }[];
};

export type EbayOrder = {
  orderId?: string;
  creationDate?: string;
  lastModifiedDate?: string;
  orderPaymentStatus?: string;
  cancelStatus?: { cancelState?: string };
  pricingSummary?: {
    priceSubtotal?: EbayAmount;
    priceDiscount?: EbayAmount;
    deliveryCost?: EbayAmount;
    deliveryDiscount?: EbayAmount;
    total?: EbayAmount;
  };
  paymentSummary?: { refunds?: { amount?: EbayAmount; refundStatus?: string }[] };
  /** All of eBay's fees for the order, taken from the payout. */
  totalMarketplaceFee?: EbayAmount;
  lineItems?: EbayLineItem[];
};

/** One sale, ready for the ebay_import_sales database function. */
export type ImportRow = {
  ebay_order_id: string;
  ebay_line_item_id: string;
  ebay_item_id: string | null;
  sold_on: string;
  title: string;
  sale_price: number;
  shipping_charged: number;
  /** null when eBay hasn't worked out the fees yet: keeps what's there. */
  fees: number | null;
  refunded: number;
  /** A cancelled order is only recorded if it was imported before it was cancelled. */
  skip_if_new: boolean;
  /** How many units the line was for, so each sale takes the right share of the item's cost. */
  quantity: number;
};

export type OrderResult = {
  rows: ImportRow[];
  currency: string | null;
  skipped: "unpaid" | "no-lines" | null;
};

const cents = (amount: EbayAmount | undefined) => toCents(amount?.value);
const has = (amount: EbayAmount | undefined) =>
  amount?.value !== undefined && amount.value !== "" && Number.isFinite(Number(amount.value));

/**
 * Split a total into parts in proportion to the weights, in whole cents that
 * add back up exactly. Equal parts if every weight is zero.
 */
export function allocate(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const safe = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const sum = safe.reduce((a, b) => a + b, 0);
  const shares = sum > 0 ? safe.map((w) => (total * w) / sum) : safe.map(() => total / n);
  const parts = shares.map((s) => Math.floor(s));
  let left = total - parts.reduce((a, b) => a + b, 0);
  // Hand out the leftover cents to the largest remainders first.
  const order = shares
    .map((s, i) => ({ i, r: s - Math.floor(s) }))
    .sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; left > 0 && n > 0; k = (k + 1) % n, left--) parts[order[k].i] += 1;
  return parts;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function isCancelled(order: EbayOrder): boolean {
  return /^CANCEL+ED$/i.test(order.cancelStatus?.cancelState ?? "");
}

export function isUnpaid(order: EbayOrder): boolean {
  return /^(PENDING|FAILED)$/i.test(order.orderPaymentStatus ?? "");
}

/** Turn one eBay order into one sale per line item. */
export function orderToSales(order: EbayOrder, timeZone: string): OrderResult {
  const currency =
    order.pricingSummary?.total?.currency ?? order.lineItems?.[0]?.lineItemCost?.currency ?? null;
  if (isUnpaid(order)) return { rows: [], currency, skipped: "unpaid" };

  const lines = (order.lineItems ?? []).filter((l) => l.lineItemId);
  if (!order.orderId || lines.length === 0) return { rows: [], currency, skipped: "no-lines" };

  // What the buyer paid for the items, after promotions.
  let prices = lines.map((l) => cents(l.discountedLineItemCost ?? l.lineItemCost));
  const ps = order.pricingSummary;
  if (has(ps?.priceSubtotal)) {
    // The order total also counts discounts given on the whole order.
    const orderItems = cents(ps?.priceSubtotal) - Math.abs(cents(ps?.priceDiscount));
    if (orderItems >= 0 && orderItems !== sum(prices)) {
      prices = allocate(orderItems, sum(prices) > 0 ? prices : lines.map((l) => cents(l.lineItemCost)));
    }
  }

  // What the buyer paid for postage, after postage discounts.
  let shipping = lines.map((l) =>
    Math.max(
      0,
      cents(l.deliveryCost?.shippingCost) +
        cents(l.deliveryCost?.handlingCost) -
        Math.abs(cents(l.deliveryCost?.discountAmount)),
    ),
  );
  if (has(ps?.deliveryCost)) {
    // e.g. a combined-postage discount on the whole order.
    const orderShipping = cents(ps?.deliveryCost) - Math.abs(cents(ps?.deliveryDiscount));
    if (orderShipping >= 0 && orderShipping !== sum(shipping)) {
      shipping = allocate(orderShipping, sum(shipping) > 0 ? shipping : prices);
    }
  }

  const income = lines.map((_, i) => prices[i] + shipping[i]);

  const fees = has(order.totalMarketplaceFee)
    ? allocate(Math.max(0, cents(order.totalMarketplaceFee)), income)
    : null;

  // Refunds: per line when eBay says which line, otherwise spread over the order.
  let refunded = lines.map((l) => sum((l.refunds ?? []).map((r) => Math.abs(cents(r.amount)))));
  if (sum(refunded) === 0) {
    const orderRefunds = sum(
      (order.paymentSummary?.refunds ?? [])
        .filter((r) => !/FAIL/i.test(r.refundStatus ?? ""))
        .map((r) => Math.abs(cents(r.amount))),
    );
    if (orderRefunds > 0) refunded = allocate(orderRefunds, income);
  }

  const cancelled = isCancelled(order);
  if (cancelled) refunded = refunded.map((r, i) => Math.max(r, income[i]));

  const created = order.creationDate ? new Date(order.creationDate) : null;
  const soldOn = todayIn(timeZone, created && !Number.isNaN(created.getTime()) ? created : new Date());

  const rows = lines.map((line, i): ImportRow => {
    const quantity = line.quantity && line.quantity > 1 ? line.quantity : 1;
    const title = (line.title ?? "").trim() || "eBay sale";
    return {
      ebay_order_id: order.orderId!,
      ebay_line_item_id: line.lineItemId!,
      ebay_item_id: line.legacyItemId ?? null,
      sold_on: soldOn,
      title: (quantity > 1 ? `${quantity} × ${title}` : title).slice(0, 200),
      sale_price: fromCents(prices[i]),
      shipping_charged: fromCents(shipping[i]),
      fees: fees ? fromCents(fees[i]) : null,
      refunded: fromCents(refunded[i]),
      skip_if_new: cancelled,
      quantity,
    };
  });
  return { rows, currency, skipped: null };
}
