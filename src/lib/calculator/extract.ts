// Reading a marketplace listing you pasted in. This is plain pattern matching
// on your own copy of the text: nothing is fetched, sent or stored, and
// nothing in the text is ever treated as an instruction.

import { parseMoneyInput } from "@/lib/money";
import { capacities } from "./match";

export type Flag = {
  kind: "price" | "condition" | "missing" | "claim";
  message: string;
  /** The words in the listing that raised it. */
  words: string;
};

export type Extracted = {
  title: string;
  /** First price found, in cents, or null. */
  priceCents: number | null;
  /** Every distinct price written, in cents. */
  prices: number[];
  currency: string | null;
  capacitiesGb: number[];
  condition: string | null;
  flags: Flag[];
  /** One thing to check with the seller first, if any. */
  question: string | null;
};

const CURRENCY_HINTS: [RegExp, string][] = [
  [/\b(?:AUD|A\$|AU\$)/i, "AUD"],
  [/\bNZ\$|\bNZD\b/i, "NZD"],
  [/\bUS\$|\bUSD\b/i, "USD"],
  [/£|\bGBP\b/, "GBP"],
  [/€|\bEUR\b/, "EUR"],
  [/\bC\$|\bCAD\b/i, "CAD"],
];

const PRICE_WARNINGS: [RegExp, string][] = [
  [/\bdeposit\b/i, "This might be a deposit, not the full price."],
  [/\b(?:per (?:week|wk|fortnight|month|mth)|\/\s?(?:week|wk|month|mth)|weekly|monthly|afterpay|zip ?pay|instal+ments?|payment plan)\b/i, "This might be a payment instalment, not the full price."],
  [/\b(?:each|per item|per piece|ea)\b/i, "This price might be for one of several."],
  [/\b(?:for (?:both|all|the lot|the pair)|bundle|lot of|job lot|set of \d+|\d+\s?x\s)/i, "This price might be for a bundle, not one item."],
  [/\b(?:starting (?:at|from)|from \$|ono|or near(?:est)? offer|obo|make an offer|offers?)\b/i, "The seller may take less than this."],
];

const CONDITIONS: [RegExp, string][] = [
  [/\bbrand new\b|\bnew in box\b|\bsealed\b|\bBNIB\b|\bunopened\b/i, "New"],
  [/\blike new\b|\bexcellent condition\b|\bmint\b/i, "Used, like new"],
  [/\bgood condition\b|\bused\b|\bpre-?owned\b|\bsecond ?hand\b/i, "Used"],
  [/\bfor parts\b|\bnot working\b|\bfaulty\b|\bbroken\b|\bspares\b|\bas is\b/i, "For parts or not working"],
];

const PROBLEMS: [RegExp, Flag["kind"], string][] = [
  [/\bcrack(?:ed|s)?\b|\bchip(?:ped|s)?\b|\bdent(?:ed|s)?\b|\bscratch(?:ed|es)?\b|\bscuff(?:ed|s)?\b|\bstain(?:ed|s)?\b|\bmark(?:ed|s)\b|\bwear\b/i, "condition", "Mentions damage or wear."],
  [/\b(?:no|without|missing)\s+(?:the\s+)?(?:charger|cable|box|remote|controller|manual|lid|power (?:supply|cord|brick)|accessories|case|strap|battery)\b/i, "missing", "Something isn't included."],
  [/\bbattery (?:health|life)\b[^.\n]{0,20}\b(?:[1-7]\d)\s?%/i, "condition", "Battery health is mentioned."],
  [/\b(?:locked|icloud|activation lock|blacklisted|banned|bad imei)\b/i, "condition", "May be locked or blocked."],
  [/\b(?:genuine|authentic|original|legit)\b/i, "claim", "The seller says it's genuine. That's their claim: Resale Ledger can't confirm it."],
  [/\b(?:replica|copy|inspired|style|dupe|aaa|1:1)\b/i, "claim", "Words that suggest it may not be the real brand."],
];

/** Prices written with a currency sign or code, like "$120", "A$95.50", "120 AUD". */
function findPrices(text: string): number[] {
  const out: number[] = [];
  const re = /(?:(?:A|AU|NZ|US|C)?\$|£|€|\b(?:AUD|NZD|USD|GBP|EUR|CAD)\s?)\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?|\b(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?\s?(?:AUD|NZD|USD|GBP|EUR|CAD|dollars)\b/gi;
  for (const m of text.matchAll(re)) {
    const whole = m[1] ?? m[3];
    const frac = m[2] ?? m[4] ?? "";
    const cents = parseMoneyInput(frac ? `${whole}.${frac}` : whole);
    if (cents !== null && cents > 0 && !out.includes(cents)) out.push(cents);
  }
  return out;
}

export function extractListing(raw: string): Extracted {
  const text = raw.normalize("NFC").slice(0, 10_000);
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const title = (lines.find((l) => !/^(?:[A-Z]{1,3})?\$|^\d/.test(l)) ?? lines[0] ?? "").slice(0, 200);
  const prices = findPrices(text);
  const currency = CURRENCY_HINTS.find(([re]) => re.test(text))?.[1] ?? null;
  const flags: Flag[] = [];

  for (const [re, message] of PRICE_WARNINGS) {
    const m = text.match(re);
    if (m) flags.push({ kind: "price", message, words: m[0] });
  }
  if (prices.length > 1) {
    flags.push({
      kind: "price",
      message: "More than one price is mentioned. Check which one is for the whole item.",
      words: prices.map((c) => `$${(c / 100).toFixed(2)}`).join(", "),
    });
  }
  for (const [re, kind, message] of PROBLEMS) {
    const m = text.match(re);
    if (m) flags.push({ kind, message, words: m[0] });
  }

  const condMatch = CONDITIONS.map(([re, label]) => ({ m: text.match(re), label })).find((c) => c.m);
  const capacitiesGb = capacities(text);

  let question: string | null = null;
  if (flags.some((f) => f.kind === "price" && f.message.includes("full price"))) {
    question = "Hi, is that the full price for the item, or a deposit or payment amount?";
  } else if (flags.some((f) => f.kind === "price" && /one of several|bundle/.test(f.message))) {
    question = "Hi, is that price for one item or for everything in the listing?";
  } else if (capacitiesGb.length > 1) {
    question = `Hi, which storage size is this one: ${capacitiesGb.map(gbLabel).join(" or ")}?`;
  } else if (/\b(?:iphone|ipad|macbook|galaxy|pixel|ssd|switch|ps5|xbox)\b/i.test(text) && capacitiesGb.length === 0) {
    question = "Hi, what storage size is it?";
  } else if (flags.some((f) => f.kind === "missing")) {
    question = "Hi, does it come with everything it came with new? What's not included?";
  }

  return {
    title,
    priceCents: prices[0] ?? null,
    prices,
    currency,
    capacitiesGb,
    condition: condMatch?.label ?? null,
    flags,
    question,
  };
}

export function gbLabel(gb: number): string {
  return gb >= 1024 && gb % 1024 === 0 ? `${gb / 1024}TB` : `${gb}GB`;
}

export type ReferenceLink = { ok: true; url: string } | { ok: false; reason: string };

/**
 * A Facebook Marketplace link kept only as a note for you to tap. It's never
 * opened, fetched or read by Resale Ledger.
 */
export function checkReferenceLink(input: string): ReferenceLink {
  const s = input.trim();
  if (!s) return { ok: false, reason: "No link." };
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return { ok: false, reason: "That isn't a web address." };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "Only https:// links are kept." };
  if (url.username || url.password || url.port) return { ok: false, reason: "That link has extra parts that aren't allowed." };
  const host = url.hostname.toLowerCase();
  const allowed = ["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "fb.com", "www.fb.com", "fb.me"];
  if (!allowed.includes(host)) return { ok: false, reason: "Only Facebook links are kept here." };
  return { ok: true, url: url.toString() };
}
