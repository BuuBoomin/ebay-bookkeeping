import { describe, expect, it } from "vitest";
import { guessSettings } from "./guess-settings";

describe("guessSettings", () => {
  it.each([
    ["Australia/Sydney", "AUD", 7],
    ["Pacific/Auckland", "NZD", 4],
    ["Europe/London", "GBP", 4],
    ["Europe/Berlin", "EUR", 1],
    ["America/Toronto", "CAD", 1],
    ["America/Chicago", "USD", 1],
    ["UTC", "USD", 1],
  ])("%s → %s, tax year from month %i", (tz, currency, month) => {
    expect(guessSettings(tz)).toEqual({ currency, taxYearStartMonth: month });
  });
});
