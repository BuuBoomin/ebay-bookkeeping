// Money is stored in the database as numeric(12,2) and arrives here as a
// JavaScript number (e.g. 12.5). All arithmetic happens in whole cents so
// totals never pick up floating point errors like 0.1 + 0.2.

export const CURRENCIES = [
  { code: "AUD", label: "Australian dollar (A$)", locale: "en-AU" },
  { code: "CAD", label: "Canadian dollar (C$)", locale: "en-CA" },
  { code: "EUR", label: "Euro (€)", locale: "en-IE" },
  { code: "GBP", label: "British pound (£)", locale: "en-GB" },
  { code: "NZD", label: "New Zealand dollar (NZ$)", locale: "en-NZ" },
  { code: "USD", label: "US dollar ($)", locale: "en-US" },
] as const;

export type CurrencyCode = (typeof CURRENCIES)[number]["code"];

export function isCurrency(value: string): value is CurrencyCode {
  return CURRENCIES.some((c) => c.code === value);
}

export function localeFor(currency: string): string {
  return CURRENCIES.find((c) => c.code === currency)?.locale ?? "en-US";
}

/** Convert a database amount (12.5) to whole cents (1250). */
export function toCents(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** Convert whole cents back to the amount sent to the database. */
export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/**
 * Parse what someone typed into a money field: "12", "12.5", "$12.50",
 * "1,234.56". Returns cents, or null if it is not a valid amount.
 * An empty field counts as zero.
 */
export function parseMoneyInput(input: string): number | null {
  if (input.trim() === "") return 0;
  // Drop spaces, thousands separators and a leading currency symbol ("A$", "£").
  const cleaned = input.trim().replace(/[\s,]/g, "").replace(/^[^\d.-]+/, "");
  if (cleaned === "") return null;
  if (!/^-?\d*(\.\d{0,2})?$/.test(cleaned) || cleaned === "." || cleaned === "-") return null;
  const negative = cleaned.startsWith("-");
  const [whole = "0", fraction = ""] = cleaned.replace("-", "").split(".");
  const cents = Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

/** Format cents as an editable string for an input field: 1250 -> "12.50". */
export function centsToInput(cents: number): string {
  if (!cents) return "";
  return (cents / 100).toFixed(2);
}

/** Split a total into n parts that add back up exactly (remainder goes to the first parts). */
export function splitEvenly(totalCents: number, parts: number): number[] {
  if (parts <= 0) return [];
  const base = Math.floor(totalCents / parts);
  const remainder = totalCents - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < remainder ? 1 : 0));
}

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat(localeFor(currency), {
    style: "currency",
    currency,
  }).format(cents / 100);
}

export function currencySymbol(currency: string): string {
  const parts = new Intl.NumberFormat(localeFor(currency), {
    style: "currency",
    currency,
  }).formatToParts(0);
  return parts.find((p) => p.type === "currency")?.value ?? currency;
}
