import { describe, expect, it } from "vitest";
import { isIsoDate, resolvePeriod, todayIn } from "./periods";

describe("resolvePeriod", () => {
  it("defaults to this month", () => {
    expect(resolvePeriod(undefined, "2026-02-14", 1)).toMatchObject({
      key: "this-month",
      label: "February 2026",
      start: "2026-02-01",
      end: "2026-02-28",
    });
  });

  it("handles last month across a year boundary", () => {
    expect(resolvePeriod("last-month", "2026-01-10", 1)).toMatchObject({
      label: "December 2025",
      start: "2025-12-01",
      end: "2025-12-31",
    });
  });

  it("handles leap years", () => {
    expect(resolvePeriod("this-month", "2028-02-01", 1).end).toBe("2028-02-29");
  });

  it("uses calendar years when the tax year starts in January", () => {
    expect(resolvePeriod("this-tax-year", "2026-12-15", 1)).toMatchObject({
      name: "This year",
      label: "2026",
      start: "2026-01-01",
      end: "2026-12-31",
    });
    expect(resolvePeriod("last-tax-year", "2026-12-15", 1)).toMatchObject({
      start: "2025-01-01",
      end: "2025-12-31",
    });
  });

  it("handles a July tax year (e.g. Australia)", () => {
    expect(resolvePeriod("this-tax-year", "2026-12-15", 7)).toMatchObject({
      name: "This tax year",
      label: "Jul 2026 – Jun 2027",
      start: "2026-07-01",
      end: "2027-06-30",
    });
    expect(resolvePeriod("this-tax-year", "2027-03-01", 7).start).toBe("2026-07-01");
    expect(resolvePeriod("last-tax-year", "2026-12-15", 7)).toMatchObject({
      start: "2025-07-01",
      end: "2026-06-30",
    });
  });

  it("handles an April tax year (UK style months)", () => {
    expect(resolvePeriod("this-tax-year", "2026-03-31", 4)).toMatchObject({
      label: "Apr 2025 – Mar 2026",
      start: "2025-04-01",
      end: "2026-03-31",
    });
  });

  it("has no limits for all time and ignores unknown keys", () => {
    expect(resolvePeriod("all", "2026-12-15", 1)).toMatchObject({ start: null, end: null });
    expect(resolvePeriod("bogus", "2026-12-15", 1).key).toBe("this-month");
  });
});

describe("todayIn", () => {
  it("uses the person's timezone, not the server's", () => {
    const now = new Date("2026-11-30T20:00:00Z");
    expect(todayIn("UTC", now)).toBe("2026-11-30");
    expect(todayIn("Australia/Sydney", now)).toBe("2026-12-01");
    expect(todayIn("America/Los_Angeles", now)).toBe("2026-11-30");
    expect(todayIn("Not/AZone", now)).toBe("2026-11-30");
  });
});

describe("isIsoDate", () => {
  it("accepts only real dates", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("26-2-1")).toBe(false);
  });
});
