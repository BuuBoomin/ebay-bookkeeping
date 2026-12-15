// Turning sold prices into an expected resale, and listed/sold dates into a
// selling time. Both need at least three real data points; with fewer, the
// answer says so rather than guessing.

export const MIN_SALES = 3;
export const MIN_DATE_PAIRS = 3;

export type SoldEvidence = {
  id: string;
  /** Sold price plus the postage the buyer paid, before tax, in cents. */
  totalCents: number;
  currency: string;
  /** YYYY-MM-DD */
  soldOn: string;
  /** YYYY-MM-DD, when known. */
  listedOn?: string | null;
  title: string;
  source: "my-sales" | "manual";
};

export type Exclusion = { id: string; title: string; reason: string };

/** Median of whole cents; for an even count, the midpoint rounded half up. */
export function medianCents(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export type ResaleEstimate =
  | {
      status: "ok";
      medianCents: number;
      count: number;
      from: string;
      to: string;
      used: SoldEvidence[];
      excluded: Exclusion[];
    }
  | { status: "not-enough"; count: number; used: SoldEvidence[]; excluded: Exclusion[] };

/**
 * The median of at least three distinct sales in the right currency. Sales
 * in another currency, with no amount, or repeated are left out and listed.
 */
export function estimateResale(evidence: SoldEvidence[], currency: string): ResaleEstimate {
  const used: SoldEvidence[] = [];
  const excluded: Exclusion[] = [];
  const seen = new Set<string>();
  for (const e of evidence) {
    const key = `${e.source}:${e.id}`;
    if (seen.has(key)) {
      excluded.push({ id: e.id, title: e.title, reason: "Duplicate of a sale already counted" });
      continue;
    }
    seen.add(key);
    if (e.currency !== currency) {
      excluded.push({ id: e.id, title: e.title, reason: `In ${e.currency}, not ${currency}` });
    } else if (!Number.isSafeInteger(e.totalCents) || e.totalCents <= 0) {
      excluded.push({ id: e.id, title: e.title, reason: "No sold amount" });
    } else {
      used.push(e);
    }
  }
  if (used.length < MIN_SALES) return { status: "not-enough", count: used.length, used, excluded };
  const dates = used.map((e) => e.soldOn).sort();
  return {
    status: "ok",
    medianCents: medianCents(used.map((e) => e.totalCents)) as number,
    count: used.length,
    from: dates[0],
    to: dates[dates.length - 1],
    used,
    excluded,
  };
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export type SellingTime =
  | { status: "ok"; medianDays: number; pairs: number }
  | { status: "not-enough"; pairs: number; message: string };

export const NOT_ENOUGH_TIME_DATA = "Not enough data to estimate selling time";

/** Median days from listing to sale, from sales that have both dates. */
export function estimateSellingTime(evidence: SoldEvidence[]): SellingTime {
  const days = evidence
    .filter((e) => e.listedOn && /^\d{4}-\d{2}-\d{2}$/.test(e.listedOn))
    .map((e) => daysBetween(e.listedOn as string, e.soldOn))
    .filter((d) => Number.isFinite(d) && d >= 0);
  if (days.length < MIN_DATE_PAIRS) {
    return { status: "not-enough", pairs: days.length, message: NOT_ENOUGH_TIME_DATA };
  }
  return { status: "ok", medianDays: medianCents(days) as number, pairs: days.length };
}
