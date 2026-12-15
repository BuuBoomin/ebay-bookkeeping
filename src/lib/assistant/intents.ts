// Ask Resale Ledger: turning a typed question into one of a short, fixed
// list of read-only lookups. No AI is involved, so an answer is only ever
// figures worked out from your own records. Anything that isn't one of these
// questions gets "I can't answer that yet", never a guess.

import { parseCents } from "@/lib/calculator/deal";
import type { PeriodKey } from "@/lib/periods";

/** Lookups that read your records on the server. */
export type LedgerQuery =
  | { op: "findMyExactSales"; name: string; barcode?: string }
  | { op: "getProfitReport"; period: PeriodKey }
  | { op: "getAgedListings"; days: number }
  | { op: "getUnsoldCost" }
  | { op: "rankCompletedSales"; period: PeriodKey };

/** Every question the assistant understands. */
export type Intent = LedgerQuery | { op: "simulateOffer"; offerCents: number };

export const LEDGER_OPS = [
  "findMyExactSales",
  "getProfitReport",
  "getAgedListings",
  "getUnsoldCost",
  "rankCompletedSales",
] as const satisfies readonly LedgerQuery["op"][];

export const SUGGESTED_QUESTIONS = [
  "What if they take $90?",
  "Have I sold this before?",
  "How much did I make this month?",
  "Which items have been listed for over 60 days?",
  "How much money do I have tied up in unsold stock?",
  "Which items made me the most?",
];

function periodIn(q: string, fallback: PeriodKey): PeriodKey {
  if (/\blast month\b/.test(q)) return "last-month";
  if (/\bthis month\b|\bthe month\b/.test(q)) return "this-month";
  if (/\blast (?:tax|financial|fiscal|fy) ?year\b|\blast fy\b/.test(q)) return "last-tax-year";
  if (/\b(?:this|the) (?:tax|financial|fiscal) year\b|\bthis fy\b|\bthis year\b/.test(q)) return "this-tax-year";
  if (/\b(?:all time|ever|overall|in total|so far)\b/.test(q)) return "all";
  return fallback;
}

/** Which lookup a question asks for, or null if it isn't one we can answer. */
export function routeQuestion(question: string): Intent | null {
  const q = question.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 300);
  if (!q) return null;

  const offer = q.match(
    /\b(?:what if|if) (?:they|he|she|the seller|seller|i) (?:take|takes|accept|accepts|go|goes|do|does|agree to|pay)s? (?:to |for )?(\$?\s?[\d,]+(?:\.\d{1,2})?)/,
  ) ?? q.match(/\b(?:offer|try|at)\s+(\$\s?[\d,]+(?:\.\d{1,2})?)/);
  if (offer) {
    const cents = parseCents(offer[1]);
    if (cents !== null && Number.isSafeInteger(cents) && cents >= 0) return { op: "simulateOffer", offerCents: cents };
  }

  if (/\b(?:have|did|has) i (?:ever )?sold (?:this|it|one|these)\b|\bsold (?:this|one) before\b/.test(q)) {
    return { op: "findMyExactSales", name: "" };
  }

  const aged = q.match(/\b(?:listed|up|live|on ebay|unsold|sitting)\b.*?\b(?:over|more than|longer than|at least|>)\s?(\d{1,4}) ?days?\b/);
  if (aged) return { op: "getAgedListings", days: Math.min(Number(aged[1]), 3650) };
  if (/\b(?:old|stale|aged|oldest) listings?\b/.test(q)) return { op: "getAgedListings", days: 60 };

  if (/\btied up\b|\bunsold stock\b|\bstock (?:worth|value|cost)\b|\bvalue of (?:my )?stock\b|\bin stock (?:worth|cost)\b/.test(q)) {
    return { op: "getUnsoldCost" };
  }

  if (/\bmade me the most\b|\bmost profitable\b|\bbest (?:sellers?|items?|sales?|flips?)\b|\btop (?:items?|sales?|flips?)\b|\bmade the most\b/.test(q)) {
    return { op: "rankCompletedSales", period: periodIn(q, "all") };
  }

  if (/\bhow much (?:did|have|do) i (?:make|made|earn|earned|profit)\b|\b(?:my )?profit\b|\bhow (?:am i|did i) do(?:ing)?\b/.test(q)) {
    return { op: "getProfitReport", period: periodIn(q, "this-month") };
  }

  return null;
}
