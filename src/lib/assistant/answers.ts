// The shape of every answer, shared by the server lookups and the screens.

export type AnswerLabel = "This deal" | "My business" | "My sales" | "eBay market";

export type AnswerRecord = {
  title: string;
  meta?: string;
  amount?: string;
  href?: string;
};

export type Answer = {
  label: AnswerLabel;
  /** The direct answer, one or two sentences. */
  text: string;
  /** What dates it covers, e.g. "December 2026". */
  period?: string;
  records?: AnswerRecord[];
  /** Records shown apart because they weren't counted, with why. */
  setAside?: AnswerRecord[];
  /** How the figure was worked out, one step per line. */
  calculation?: string[];
  links?: { href: string; label: string }[];
  /** Shown when the answer rests on figures you typed in rather than records. */
  scenario?: string;
};

/** A past sale offered as evidence for a deal, in whole cents. */
export type SaleEvidence = {
  id: string;
  title: string;
  soldOn: string;
  totalCents: number;
  href: string;
};

export type ExactSalesResult =
  | { status: "unavailable"; message: string }
  | {
      status: "ok";
      currency: string;
      sales: SaleEvidence[];
      excluded: { title: string; reason: string; href: string }[];
      nearMisses: { title: string; reason: string; words: string; href: string }[];
    };
