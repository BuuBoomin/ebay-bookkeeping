import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { formatMoney, isCurrency, localeFor, toCents } from "@/lib/money";
import { isValidTimeZone, todayIn } from "@/lib/periods";
import { createClient } from "@/lib/supabase/server";

export const TIMEZONE_COOKIE = "tz";

/**
 * The signed-in user and a Supabase client acting as them. Sends the visitor
 * to the login page if they aren't signed in. Call this at the start of every
 * server component, server action and route handler that touches data.
 */
export const getSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  return { supabase, userId, email: (data.claims.email as string | undefined) ?? "" };
});

export type Formatters = ReturnType<typeof makeFormatters>;

export function makeFormatters(currency: string) {
  const locale = localeFor(currency);
  const dateFormat = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const monthFormat = new Intl.DateTimeFormat(locale, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return {
    currency,
    /** Format whole cents. */
    money: (cents: number) => formatMoney(cents, currency),
    /** Format a database amount like 12.5. */
    amount: (value: number | null | undefined) => formatMoney(toCents(value), currency),
    /** Format a YYYY-MM-DD date. */
    date: (value: string) => dateFormat.format(new Date(`${value}T00:00:00Z`)),
    /** Format the month of a YYYY-MM-DD date. */
    month: (value: string) => monthFormat.format(new Date(`${value}T00:00:00Z`)),
  };
}

/**
 * Everything a page needs: the session, the user's settings, today's date in
 * their timezone, and formatters for their currency.
 */
export const getContext = cache(async () => {
  const session = await getSession();
  const [{ data: settings, error: settingsError }, cookieStore] = await Promise.all([
    session.supabase.from("settings").select("*").maybeSingle(),
    cookies(),
  ]);

  const tzCookie = cookieStore.get(TIMEZONE_COOKIE)?.value ?? "";
  const timeZoneKnown = Boolean(tzCookie && isValidTimeZone(tzCookie));
  const timeZone = timeZoneKnown ? tzCookie : "UTC";
  const currency = settings && isCurrency(settings.currency) ? settings.currency : "USD";

  return {
    ...session,
    hasSettings: Boolean(settings),
    /** Set when the settings couldn't be read, e.g. the database isn't set up. */
    settingsError,
    currency,
    taxYearStartMonth: settings?.tax_year_start_month ?? 1,
    timeZone,
    /** Whether the time zone came from the browser rather than a guess. */
    timeZoneKnown,
    today: todayIn(timeZone),
    fmt: makeFormatters(currency),
  };
});

export type PageContext = Awaited<ReturnType<typeof getContext>>;
