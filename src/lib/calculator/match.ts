// Deciding whether a past sale is the same thing as the item you're looking
// at. Only exact matches count: the same barcode, or the same full name once
// letter case and spacing are ignored. Nothing fuzzy, and a barcode search
// never quietly turns into a name search.

/** Same text with letter case, accents' encoding and repeated spaces ignored. */
export function normalizeName(name: string): string {
  return name.normalize("NFC").toLocaleLowerCase("en").replace(/\s+/g, " ").trim();
}

export function sameName(a: string, b: string): boolean {
  const na = normalizeName(a);
  return na !== "" && na === normalizeName(b);
}

export type BarcodeCheck =
  | { ok: true; kind: "UPC-A" | "EAN-13" | "EAN-8" | "GTIN-14"; digits: string; gtin14: string }
  | { ok: false; reason: string };

/** Checks a UPC or EAN barcode, keeping any leading zeros. */
export function checkBarcode(input: string): BarcodeCheck {
  const digits = input.replace(/[\s-]/g, "");
  if (!/^\d+$/.test(digits)) return { ok: false, reason: "A barcode is numbers only." };
  const kinds = { 8: "EAN-8", 12: "UPC-A", 13: "EAN-13", 14: "GTIN-14" } as const;
  const kind = kinds[digits.length as keyof typeof kinds];
  if (!kind) return { ok: false, reason: "A barcode has 8, 12, 13 or 14 digits." };
  const body = digits.slice(0, -1);
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    // Weights alternate 3, 1, 3… starting from the digit next to the check digit.
    sum += Number(body[body.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  }
  const check = (10 - (sum % 10)) % 10;
  if (check !== Number(digits[digits.length - 1])) {
    return { ok: false, reason: "The last digit doesn't check out. Check the barcode was copied correctly." };
  }
  return { ok: true, kind, digits, gtin14: digits.padStart(14, "0") };
}

/** True when two valid barcodes name the same product (a UPC-A is an EAN-13 starting with 0). */
export function sameBarcode(a: string, b: string): boolean {
  const ca = checkBarcode(a);
  const cb = checkBarcode(b);
  return ca.ok && cb.ok && ca.gtin14 === cb.gtin14;
}

/** Words that mean a listing is something other than the item itself. */
const NOT_THE_ITEM: { pattern: RegExp; reason: string }[] = [
  { pattern: /\b(?:case|cover|skin|sleeve|protector)\s+(?:for|to suit|suits)\b/i, reason: "An accessory for the item" },
  { pattern: /\bempty box\b|\bbox only\b/i, reason: "Just the box" },
  { pattern: /\b(?:job\s+)?lot of\b|\bbulk lot\b|\bjob lot\b|\bbundle\b/i, reason: "A lot or bundle" },
  { pattern: /\bfor parts\b|\bparts only\b|\bspares\b|\bnot working\b|\bfaulty\b|\bbroken\b|\bfor repair\b/i, reason: "For parts or not working" },
  { pattern: /\breplacement\b/i, reason: "A replacement part" },
];

export type Exclusion = { reason: string; words: string };

/** Why a listing title isn't the item itself, with the words that gave it away. */
export function notTheItem(title: string): Exclusion | null {
  for (const { pattern, reason } of NOT_THE_ITEM) {
    const m = title.match(pattern);
    if (m) return { reason, words: m[0] };
  }
  return null;
}

/** Storage sizes ("256GB", "1 TB") written in a title, as gigabytes. */
export function capacities(text: string): number[] {
  const out = new Set<number>();
  for (const m of text.matchAll(/\b(\d+(?:\.\d+)?)\s?(gb|tb)\b/gi)) {
    out.add(Math.round(Number(m[1]) * (m[2].toLowerCase() === "tb" ? 1024 : 1)));
  }
  return [...out];
}

export type MatchResult =
  | { status: "match" }
  | { status: "excluded"; reason: string; words: string }
  | { status: "no-match" };

/**
 * Past sales that look close but aren't an exact match: the item name
 * appears inside a longer title. Shown apart, never counted.
 */
export function nearMiss(itemName: string, saleTitle: string): MatchResult {
  const item = normalizeName(itemName);
  const sale = normalizeName(saleTitle);
  if (!item || item === sale || !sale.includes(item)) return { status: "no-match" };
  const excluded = notTheItem(saleTitle);
  if (excluded && !notTheItem(itemName)) return { status: "excluded", ...excluded };
  const want = capacities(itemName);
  const got = capacities(saleTitle);
  if (got.some((g) => !want.includes(g))) {
    return { status: "excluded", reason: "A different size", words: saleTitle.match(/\b\d+(?:\.\d+)?\s?(?:gb|tb)\b/i)?.[0] ?? "" };
  }
  return { status: "excluded", reason: "Not the exact same name", words: "" };
}
