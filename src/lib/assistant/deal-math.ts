// Working out a deal from what's been typed into the analyzer. Shared by the
// analyzer and Ask Resale Ledger so both always show the same figures.

import { evaluateDeal, offerLimit, parseCents, parsePercentBps, type DealInputs } from "@/lib/calculator/deal";
import { estimateResale, estimateSellingTime, MIN_SALES, type SoldEvidence } from "@/lib/calculator/stats";
import type { DealDraft } from "./deal-store";

/** A field's cents, or null when blank or not a valid amount. */
export function cents(value: string): number | null {
  const c = parseCents(value);
  return c === null || Number.isNaN(c) ? null : c;
}

export function manualEvidence(draft: DealDraft): SoldEvidence[] {
  return draft.manualSales.flatMap((m) => {
    const total = cents(m.amount);
    if (total === null || !/^\d{4}-\d{2}-\d{2}$/.test(m.soldOn)) return [];
    return [{
      id: m.id,
      totalCents: total,
      currency: draft.currency,
      soldOn: m.soldOn,
      listedOn: m.listedOn || null,
      title: draft.name,
      source: "manual" as const,
    }];
  });
}

export type Resale = {
  cents: number | null;
  /** Where the figure came from, shown next to every answer that uses it. */
  label: string;
  evidenceCount: number;
  /** True when it rests on figures you typed rather than recorded sales. */
  scenario: boolean;
};

export function resaleFor(draft: DealDraft): Resale {
  switch (draft.resaleSource) {
    case "my-sales": {
      const s = draft.mySales;
      const ok = s && s.count >= MIN_SALES && s.medianCents !== null;
      return { cents: ok ? s.medianCents : null, label: "Median of my sales", evidenceCount: s?.count ?? 0, scenario: false };
    }
    case "ebay-market": {
      const est = estimateResale(manualEvidence(draft), draft.currency);
      return {
        cents: est.status === "ok" ? est.medianCents : null,
        label: "Median of eBay sold prices I entered",
        evidenceCount: est.count,
        scenario: false,
      };
    }
    case "estimate":
      return { cents: cents(draft.estimate), label: "My estimate", evidenceCount: 0, scenario: true };
    default:
      return { cents: null, label: "Not chosen yet", evidenceCount: 0, scenario: false };
  }
}

export function dealInputs(draft: DealDraft, offerOverride?: number): DealInputs {
  return {
    asking: cents(draft.asking),
    offer: offerOverride ?? cents(draft.offer),
    buyingExtras: cents(draft.buyingExtras),
    resale: resaleFor(draft).cents,
    sellingCosts: {
      fees: cents(draft.fees),
      postage: cents(draft.postage),
      packaging: cents(draft.packaging),
      ads: cents(draft.ads),
      other: cents(draft.other),
    },
    sellingCostsTotal: cents(draft.sellingTotal),
  };
}

export function goals(draft: DealDraft) {
  const roi = parsePercentBps(draft.minRoi);
  const profit = parseCents(draft.minProfit);
  return {
    minRoiBps: roi === null || Number.isNaN(roi) ? null : roi,
    minProfit: profit === null || Number.isNaN(profit) ? null : profit,
  };
}

export function analyzeDraft(draft: DealDraft, offerOverride?: number) {
  const inputs = dealInputs(draft, offerOverride);
  const g = goals(draft);
  return {
    inputs,
    outcome: evaluateDeal(inputs),
    limit: offerLimit(inputs, g),
    goals: g,
    resale: resaleFor(draft),
    sellingTime: estimateSellingTime(manualEvidence(draft)),
    currencyMismatch: Boolean(draft.listingCurrency && draft.listingCurrency !== draft.currency),
  };
}

export const MISSING_LABELS: Record<string, string> = {
  offer: "asking price or offer",
  buyingExtras: "pickup and buying costs",
  resale: "expected sale price",
  fees: "eBay fees",
  postage: "postage to the buyer",
  packaging: "packaging",
  ads: "promoted listing fee",
  other: "other selling costs",
};
