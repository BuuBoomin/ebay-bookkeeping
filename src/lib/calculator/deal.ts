// The deal calculator: what a buy would make, and the most you could offer to
// still meet your goals. Pure code, whole cents only, so the same inputs
// always give the same answer. Nothing here touches your books.

import { parseMoneyInput } from "@/lib/money";

/** A money amount you've entered: cents, or null if you haven't said (unknown, not zero). */
export type MaybeCents = number | null;

export type SellingCosts = {
  fees: MaybeCents;
  postage: MaybeCents;
  packaging: MaybeCents;
  ads: MaybeCents;
  other: MaybeCents;
};

export type DealInputs = {
  /** The seller's asking price, kept as it was even when you change your offer. */
  asking: MaybeCents;
  /** What you'd offer. Blank means the asking price. */
  offer: MaybeCents;
  /** Pickup, fuel and other costs of buying it, counted once. */
  buyingExtras: MaybeCents;
  /** What you expect it to sell for, including the postage the buyer pays, before tax. */
  resale: MaybeCents;
  sellingCosts: SellingCosts;
  /** One total for all selling costs, used instead of the separate ones. */
  sellingCostsTotal: MaybeCents;
};

export type MissingInput = "offer" | "buyingExtras" | "resale" | keyof SellingCosts;

export type DealOutcome =
  | { status: "missing"; missing: MissingInput[] }
  | {
      status: "ok";
      /** The offer used: yours, or the asking price. */
      offer: number;
      sellingCosts: number;
      /** Sold total less every selling cost. */
      netProceeds: number;
      /** Offer plus buying extras. */
      allInCost: number;
      profit: number;
      /** Profit ÷ all-in cost in basis points (hundredths of a percent), rounded; null at zero cost. */
      roiBps: number | null;
    };

const SELLING_KEYS: (keyof SellingCosts)[] = ["fees", "postage", "packaging", "ads", "other"];

export function isCents(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

/** Total selling costs, or the ones you still need to fill in. */
export function sellingCostsTotal(inputs: Pick<DealInputs, "sellingCosts" | "sellingCostsTotal">):
  | { total: number }
  | { missing: (keyof SellingCosts)[] } {
  if (isCents(inputs.sellingCostsTotal)) return { total: inputs.sellingCostsTotal };
  const missing = SELLING_KEYS.filter((k) => !isCents(inputs.sellingCosts[k]));
  if (missing.length) return { missing };
  return { total: SELLING_KEYS.reduce((sum, k) => sum + (inputs.sellingCosts[k] as number), 0) };
}

export function evaluateDeal(inputs: DealInputs): DealOutcome {
  const missing: MissingInput[] = [];
  const offer = isCents(inputs.offer) ? inputs.offer : inputs.asking;
  if (!isCents(offer)) missing.push("offer");
  if (!isCents(inputs.buyingExtras)) missing.push("buyingExtras");
  if (!isCents(inputs.resale)) missing.push("resale");
  const selling = sellingCostsTotal(inputs);
  if ("missing" in selling) missing.push(...selling.missing);
  if (missing.length || !isCents(offer) || "missing" in selling) return { status: "missing", missing };

  const netProceeds = (inputs.resale as number) - selling.total;
  const allInCost = offer + (inputs.buyingExtras as number);
  const profit = netProceeds - allInCost;
  return {
    status: "ok",
    offer,
    sellingCosts: selling.total,
    netProceeds,
    allInCost,
    profit,
    roiBps: allInCost > 0 ? Math.round((profit * 10_000) / allInCost) : null,
  };
}

/** "26.09%" from basis points. */
export function formatRoi(roiBps: number | null): string {
  if (roiBps === null) return "Not available";
  const sign = roiBps < 0 ? "−" : "";
  const abs = Math.abs(roiBps);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}%`;
}

export type Goals = {
  /** Minimum return on what you pay, in basis points (5000 = 50%). Null for none. */
  minRoiBps: number | null;
  /** Minimum dollar profit, in cents. Null for none. */
  minProfit: number | null;
};

/** Whether a deal meets your goals, using exact figures rather than rounded percentages. */
export function meetsGoals(netProceeds: number, allInCost: number, goals: Goals): {
  roi: boolean | null;
  profit: boolean | null;
} {
  const profit = netProceeds - allInCost;
  return {
    roi:
      goals.minRoiBps === null
        ? null
        : allInCost > 0 && profit * 10_000 >= goals.minRoiBps * allInCost,
    profit: goals.minProfit === null ? null : profit >= goals.minProfit,
  };
}

export type OfferLimit =
  | { status: "no-goals" }
  | { status: "invalid"; reason: string }
  | { status: "missing"; missing: MissingInput[] }
  | { status: "none"; reason: string }
  | {
      status: "ok";
      /** The highest offer to the seller that meets every goal. */
      maxOffer: number;
      maxAllInCost: number;
      /** Which goal sets the limit (the stricter one). */
      limitedBy: "roi" | "profit";
    };

/**
 * The most you could offer and still meet your goals, when buying extras are
 * a fixed amount. Checked so the chosen cent meets every goal and one cent
 * more doesn't.
 */
export function offerLimit(
  inputs: Omit<DealInputs, "offer" | "asking">,
  goals: Goals,
): OfferLimit {
  if (goals.minRoiBps === null && goals.minProfit === null) return { status: "no-goals" };
  if (goals.minRoiBps !== null && (!isCents(goals.minRoiBps) || goals.minRoiBps < 0)) {
    return { status: "invalid", reason: "The return goal needs to be 0% or more." };
  }
  if (goals.minProfit !== null && !isCents(goals.minProfit)) {
    return { status: "invalid", reason: "The profit goal needs to be an amount." };
  }
  const outcome = evaluateDeal({ ...inputs, asking: 0, offer: 0 });
  if (outcome.status === "missing") return outcome;
  const net = outcome.netProceeds;
  const extras = inputs.buyingExtras as number;

  const limits: { goal: "roi" | "profit"; maxAllIn: number }[] = [];
  if (goals.minRoiBps !== null) {
    const maxAllIn = Math.floor((net * 10_000) / (10_000 + goals.minRoiBps));
    if (maxAllIn <= 0) {
      return {
        status: "none",
        reason:
          net <= 0
            ? "After selling costs there's nothing left, so no price gives that return."
            : "That return needs you to pay something, and even the smallest price misses it.",
      };
    }
    limits.push({ goal: "roi", maxAllIn });
  }
  if (goals.minProfit !== null) limits.push({ goal: "profit", maxAllIn: net - goals.minProfit });

  const strictest = limits.reduce((a, b) => (b.maxAllIn < a.maxAllIn ? b : a));
  const maxOffer = strictest.maxAllIn - extras;
  if (maxOffer < 0) {
    return {
      status: "none",
      reason: `Even a free item misses the ${strictest.goal === "roi" ? "return" : "profit"} goal once buying costs are counted.`,
    };
  }
  // Belt and braces: this cent passes every goal, and one more cent fails one.
  const passes = (offer: number) => {
    const met = meetsGoals(net, offer + extras, goals);
    return met.roi !== false && met.profit !== false;
  };
  if (!passes(maxOffer) || passes(maxOffer + 1)) {
    return { status: "none", reason: "Couldn't work out an exact limit for these goals." };
  }
  return { status: "ok", maxOffer, maxAllInCost: maxOffer + extras, limitedBy: strictest.goal };
}

/** Cents from what you typed ("$1,234.50", "90"): null for blank (unknown), NaN for nonsense. */
export function parseCents(input: string): number | null {
  if (input.trim() === "") return null;
  return parseMoneyInput(input) ?? Number.NaN;
}

/** Basis points from a percentage you typed ("50", "12.5%"), null for blank, NaN for nonsense. */
export function parsePercentBps(input: string): number | null {
  const s = input.trim().replace(/%$/, "").trim();
  if (!s) return null;
  if (!/^\d+(?:\.\d{1,2})?$/.test(s)) return Number.NaN;
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}
