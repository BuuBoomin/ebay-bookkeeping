// Estimates for what's listed on eBay: what each listing would make if it
// sold at its asking price. These are only estimates for the Listings tab:
// they never go into your reports, which use real sales.
//
// All money is in whole cents. An unknown purchase cost stays unknown
// (null), never zero.

/** What units from..to (not including to) of a cost come to, matching the database. */
export function unitsCost(cents: number, quantity: number, from: number, to: number): number {
  if (quantity < 1 || to <= from) return 0;
  const lo = Math.max(from, 0);
  const hi = Math.min(to, quantity);
  if (hi <= lo) return 0;
  const base = Math.floor(cents / quantity);
  const spare = cents % quantity;
  return (hi - lo) * base + Math.max(0, Math.min(hi, spare) - lo);
}

/**
 * eBay's standard selling fee (no shop subscription, most categories) on the
 * site your eBay account is registered on: a share of everything the buyer
 * pays, plus a fee per order. Checked against eBay's fee pages, Dec 2026.
 */
export type StandardFees = {
  site: string;
  rateBps: number;
  fixedCents: number;
  /** Orders at or under this total pay smallOrderFixedCents instead. */
  smallOrderMaxCents?: number;
  smallOrderFixedCents?: number;
};

const US_FEES: StandardFees = { site: "eBay US", rateBps: 1360, fixedCents: 40, smallOrderMaxCents: 1000, smallOrderFixedCents: 30 };
const SITE_FEES: Record<string, StandardFees> = {
  EBAY_US: US_FEES,
  EBAY_MOTORS_US: US_FEES,
  // Including GST.
  EBAY_AU: { site: "eBay Australia", rateBps: 1340, fixedCents: 30 },
};

/** The standard fee for an eBay site; eBay US's when the site isn't known. */
export function standardFees(marketplaceId: string | null | undefined): StandardFees {
  return SITE_FEES[marketplaceId ?? ""] ?? US_FEES;
}

export type Defaults = {
  /** Fee as basis points of the total the buyer pays, plus a fixed amount per sale. */
  rateBps: number;
  fixedCents: number;
  smallOrderMaxCents?: number;
  smallOrderFixedCents?: number;
  /** Typical postage you pay per sale, or null when there's nothing to go on. */
  postageCents: number | null;
  /** Typical postage the buyer pays per sale. */
  buyerPostageCents: number;
  /** Where the figures came from, shown on the page. */
  basis: { kind: "your-sales"; sales: number } | { kind: "standard"; site: string };
};

/** Typical fees and postage from your recent eBay sales, or eBay's standard rate with too few. */
export function defaultsFrom(
  recent: { income: number; fees: number; postage: number; postageCharged: number; withPostage: number; count: number },
  marketplaceId?: string | null,
): Defaults {
  if (recent.count >= 3 && recent.income > 0) {
    return {
      rateBps: Math.round((recent.fees * 10_000) / recent.income),
      fixedCents: 0,
      postageCents: recent.withPostage ? Math.round(recent.postage / recent.withPostage) : null,
      buyerPostageCents: Math.round(recent.postageCharged / recent.count),
      basis: { kind: "your-sales", sales: recent.count },
    };
  }
  const { site, ...fees } = standardFees(marketplaceId);
  return { ...fees, postageCents: null, buyerPostageCents: 0, basis: { kind: "standard", site } };
}

/** What eBay would charge on a sale where the buyer pays revenue in all. */
export function estimatedFee(revenue: number, d: Defaults): number {
  const small = d.smallOrderMaxCents !== undefined && revenue <= d.smallOrderMaxCents;
  return Math.round((revenue * d.rateBps) / 10_000) + (small ? (d.smallOrderFixedCents ?? d.fixedCents) : d.fixedCents);
}

export type CostStatus = {
  quantity: number;
  /** Total cost in cents. */
  cents: number;
  unitsSold: number;
  est_fees: number | null;
  est_postage: number | null;
  est_buyer_postage: number | null;
  est_packaging: number | null;
  est_ads: number | null;
};

export type ListingEstimate = {
  /** What the next unit cost you; null when unknown. */
  unitCost: number | null;
  revenue: number;
  sellingCosts: number;
  /** Per unit, at the asking price. */
  profit: number | null;
  roiBps: number | null;
  /** Cost of the units still for sale; null when not all of them have a cost. */
  stockCost: number | null;
  /** Profit if every unit still for sale sold at the asking price. */
  potentialProfit: number | null;
  /** Units for sale that have a recorded cost. */
  coveredUnits: number;
  postageIncluded: boolean;
};

const dollarsToCents = (v: number | null) => (v === null ? null : Math.round(v * 100));

export function estimateListing(
  priceCents: number | null,
  available: number,
  cost: CostStatus | null,
  d: Defaults,
): ListingEstimate {
  const units = Math.max(available, 0);
  const buyerPostage = dollarsToCents(cost?.est_buyer_postage ?? null) ?? d.buyerPostageCents;
  const postage = dollarsToCents(cost?.est_postage ?? null) ?? d.postageCents;
  const revenue = (priceCents ?? 0) + buyerPostage;
  const fees = dollarsToCents(cost?.est_fees ?? null) ?? estimatedFee(revenue, d);
  const sellingCosts =
    fees + (postage ?? 0) + (dollarsToCents(cost?.est_packaging ?? null) ?? 0) + (dollarsToCents(cost?.est_ads ?? null) ?? 0);

  const empty = { revenue, sellingCosts, postageIncluded: postage !== null };
  if (!cost || priceCents === null) {
    return { ...empty, unitCost: null, profit: null, roiBps: null, stockCost: null, potentialProfit: null, coveredUnits: 0 };
  }
  const sold = Math.min(cost.unitsSold, cost.quantity);
  const left = cost.quantity - sold;
  const unitCost = left > 0 ? unitsCost(cost.cents, cost.quantity, sold, sold + 1) : null;
  const profit = unitCost === null ? null : revenue - sellingCosts - unitCost;
  const covered = Math.min(left, units);
  const stockCost = units > 0 && left >= units ? unitsCost(cost.cents, cost.quantity, sold, sold + units) : null;
  return {
    ...empty,
    unitCost,
    profit,
    roiBps: profit !== null && unitCost ? Math.round((profit * 10_000) / unitCost) : null,
    stockCost,
    potentialProfit: stockCost === null ? null : units * (revenue - sellingCosts) - stockCost,
    coveredUnits: covered,
  };
}

/** Whole days between two instants, never negative. */
export function daysBetween(fromIso: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(fromIso)) / 86_400_000));
}

export const AGE_BANDS = [
  { key: "under30", label: "Under 30 days", min: 0, max: 29 },
  { key: "30to59", label: "30–59 days", min: 30, max: 59 },
  { key: "60to89", label: "60–89 days", min: 60, max: 89 },
  { key: "90plus", label: "90 days and over", min: 90, max: Infinity },
] as const;

/** Splits a total cost across units in whole cents, for showing the cost per unit. */
export function perUnit(totalCents: number, quantity: number): number {
  return quantity > 0 ? Math.floor(totalCents / quantity) : 0;
}
