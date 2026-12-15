// Date ranges for reports. Dates are plain "YYYY-MM-DD" strings (the same
// format Postgres `date` columns use), so there are no timezone surprises.

export const PERIOD_KEYS = [
  "this-month",
  "last-month",
  "this-tax-year",
  "last-tax-year",
  "all",
] as const;

export type PeriodKey = (typeof PERIOD_KEYS)[number];

export type Period = {
  key: PeriodKey;
  /** Short name for the picker, e.g. "This month". */
  name: string;
  /** Describes the actual dates, e.g. "December 2026". */
  label: string;
  start: string | null;
  end: string | null;
};

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function isPeriodKey(value: unknown): value is PeriodKey {
  return typeof value === "string" && (PERIOD_KEYS as readonly string[]).includes(value);
}

/** Today's date in the given IANA timezone, as YYYY-MM-DD. */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  try {
    // en-CA formats dates as YYYY-MM-DD.
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function iso(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Shift a (year, month) pair by `delta` months. Months are 1-12. */
function addMonths(year: number, month: number, delta: number): [number, number] {
  const index = year * 12 + (month - 1) + delta;
  return [Math.floor(index / 12), (index % 12) + 1];
}

function monthRange(year: number, month: number) {
  return { start: iso(year, month, 1), end: iso(year, month, lastDayOfMonth(year, month)) };
}

/** The tax year that contains `today`, given the month it starts in (1-12). */
function taxYearRange(todayYear: number, todayMonth: number, startMonth: number, offset: number) {
  const startYear = (todayMonth >= startMonth ? todayYear : todayYear - 1) + offset;
  const [endYear, endMonth] = addMonths(startYear, startMonth, 11);
  return {
    start: iso(startYear, startMonth, 1),
    end: iso(endYear, endMonth, lastDayOfMonth(endYear, endMonth)),
    startYear,
    endYear,
  };
}

export function taxYearName(startMonth: number, which: "this" | "last"): string {
  if (startMonth === 1) return which === "this" ? "This year" : "Last year";
  return which === "this" ? "This tax year" : "Last tax year";
}

export function resolvePeriod(
  key: string | undefined | null,
  today: string,
  taxYearStartMonth: number,
): Period {
  const periodKey: PeriodKey = isPeriodKey(key) ? key : "this-month";
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));

  switch (periodKey) {
    case "this-month": {
      const r = monthRange(year, month);
      return { key: periodKey, name: "This month", label: `${MONTHS[month - 1]} ${year}`, ...r };
    }
    case "last-month": {
      const [y, m] = addMonths(year, month, -1);
      const r = monthRange(y, m);
      return { key: periodKey, name: "Last month", label: `${MONTHS[m - 1]} ${y}`, ...r };
    }
    case "this-tax-year":
    case "last-tax-year": {
      const which = periodKey === "this-tax-year" ? "this" : "last";
      const r = taxYearRange(year, month, taxYearStartMonth, which === "this" ? 0 : -1);
      const label =
        taxYearStartMonth === 1
          ? String(r.startYear)
          : `${MONTHS[taxYearStartMonth - 1].slice(0, 3)} ${r.startYear} – ${MONTHS[
              (taxYearStartMonth + 10) % 12
            ].slice(0, 3)} ${r.endYear}`;
      return {
        key: periodKey,
        name: taxYearName(taxYearStartMonth, which),
        label,
        start: r.start,
        end: r.end,
      };
    }
    case "all":
      return { key: periodKey, name: "All time", label: "All time", start: null, end: null };
  }
}

export function allPeriods(today: string, taxYearStartMonth: number): Period[] {
  return PERIOD_KEYS.map((k) => resolvePeriod(k, today, taxYearStartMonth));
}

export function monthName(month: number): string {
  return MONTHS[month - 1];
}
