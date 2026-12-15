import type { CurrencyCode } from "@/lib/money";

const CANADA =
  /^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Montreal|Moncton|Whitehorse|Yellowknife|Iqaluit)$/;

/**
 * A starting guess for currency and tax year from the device's timezone.
 * The person confirms or changes it before anything is saved.
 */
export function guessSettings(timeZone: string): { currency: CurrencyCode; taxYearStartMonth: number } {
  if (timeZone.startsWith("Australia/")) return { currency: "AUD", taxYearStartMonth: 7 };
  if (timeZone === "Pacific/Auckland" || timeZone === "Pacific/Chatham")
    return { currency: "NZD", taxYearStartMonth: 4 };
  if (timeZone === "Europe/London" || timeZone === "Europe/Belfast")
    return { currency: "GBP", taxYearStartMonth: 4 };
  if (timeZone.startsWith("Europe/")) return { currency: "EUR", taxYearStartMonth: 1 };
  if (CANADA.test(timeZone)) return { currency: "CAD", taxYearStartMonth: 1 };
  return { currency: "USD", taxYearStartMonth: 1 };
}
