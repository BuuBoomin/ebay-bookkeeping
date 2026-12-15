import { fromCents, parseMoneyInput } from "@/lib/money";
import { isIsoDate } from "@/lib/periods";

/** What a server action hands back to its form. */
export type FormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
} | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

/**
 * Reads and checks fields from a submitted form, collecting a friendly
 * message for each field that's wrong.
 */
export class FormReader {
  readonly errors: Record<string, string> = {};

  constructor(private readonly data: FormData) {}

  get ok(): boolean {
    return Object.keys(this.errors).length === 0;
  }

  raw(name: string): string {
    const value = this.data.get(name);
    return typeof value === "string" ? value : "";
  }

  text(name: string, opts: { required?: string; max?: number } = {}): string {
    const value = this.raw(name).trim();
    const max = opts.max ?? 500;
    if (!value && opts.required) this.errors[name] = opts.required;
    else if (value.length > max) this.errors[name] = `Keep this under ${max} characters.`;
    return value.slice(0, max);
  }

  /** A money amount, returned as the number to store (e.g. 12.5). */
  money(name: string, opts: { required?: string } = {}): number {
    const input = this.raw(name);
    if (!input.trim() && opts.required) {
      this.errors[name] = opts.required;
      return 0;
    }
    const cents = parseMoneyInput(input);
    if (cents === null) {
      this.errors[name] = "Enter an amount like 12.50.";
      return 0;
    }
    if (cents < 0) {
      this.errors[name] = "This can't be negative.";
      return 0;
    }
    if (cents > 99_999_999_99) {
      this.errors[name] = "That amount is too large.";
      return 0;
    }
    return fromCents(cents);
  }

  date(name: string): string {
    const value = this.raw(name).trim();
    if (!isIsoDate(value)) {
      this.errors[name] = "Pick a date.";
      return "";
    }
    return value;
  }

  choice<T extends string>(name: string, options: readonly T[], fallback: T): T {
    const value = this.raw(name);
    return (options as readonly string[]).includes(value) ? (value as T) : fallback;
  }

  /** An optional id from a <select>; empty means none. */
  id(name: string): string | null {
    const value = this.raw(name).trim();
    if (!value) return null;
    if (!isUuid(value)) {
      this.errors[name] = "That choice isn't valid.";
      return null;
    }
    return value;
  }

  /** A receipt path, which must be inside the user's own storage folder. */
  receiptPath(name: string, userId: string): string | null {
    const value = this.raw(name).trim();
    if (!value) return null;
    if (!value.startsWith(`${userId}/`) || value.includes("..")) {
      this.errors[name] = "That receipt couldn't be attached. Try uploading it again.";
      return null;
    }
    return value;
  }
}

/** Turn a database error into something a person can act on. */
export function friendlyError(error: { message: string; code?: string }): string {
  if (error.code === "23505") {
    if (error.message.includes("sales_item_once")) {
      return "That stock item has already been sold. Pick a different item.";
    }
    return "This has already been recorded.";
  }
  if (error.message.includes("Stock item not found")) {
    return "That stock item no longer exists. Pick a different one.";
  }
  if (error.message.includes("Purchase not found")) {
    return "That purchase no longer exists.";
  }
  if (error.code === "23503" && error.message.includes("ebay_listing_costs")) {
    return "This purchase is linked to eBay listings, so it can't be deleted. Change those listings' costs first.";
  }
  if (error.message.includes("Unknown eBay listing")) {
    return "That listing isn't on eBay any more. Refresh Listings and try again.";
  }
  // The database's own messages about listing costs are written to be read.
  if (error.code === "P0001" && !/^Not (signed in|allowed)/.test(error.message)) {
    const m = error.message.replace(/^Only (\d+(?:\.\d+)?) of/, (_, amount: string) => `Only $${Number(amount).toFixed(2)} of`);
    return /[.!?]$/.test(m) ? m : `${m}.`;
  }
  return "Something went wrong saving this. Please try again.";
}
